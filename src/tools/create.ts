import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { Lesson } from '../types.js';
import { detectCategory, sanitizeDirectoryName } from '../utils/category.js';
import { loadTaxonomy, computeObsidianTags } from '../utils/taxonomy.js';
import { LessonSearcher } from '../indexer/searcher.js';
import { embed, cosineSimilarity, bufferToEmbedding } from '../embeddings/provider.js';
import { getDatabase } from '../db/index.js';

export interface CreateLessonArgs {
  id: string;
  title: string;
  content: string;
  tags: Record<string, string | string[]>;
  visibility: 'shared' | 'private';
  relevance?: 'high' | 'medium' | 'low';
  category?: string;
}

export interface DedupResult {
  isDuplicate: boolean;
  similarEntries: Array<{ id: string; title: string; similarity: number }>;
  warning?: string;
}

/**
 * Check for duplicate/similar entries by embedding similarity.
 */
export async function checkDedup(
  content: string,
  title: string,
  baseDir: string
): Promise<DedupResult> {
  const db = getDatabase(baseDir);

  const textToEmbed = `${title}\n\n${content}`.slice(0, 4000);
  let queryEmbedding: Float32Array;
  try {
    queryEmbedding = await embed(textToEmbed);
  } catch {
    return { isDuplicate: false, similarEntries: [] };
  }

  const rows = db.prepare(`
    SELECT e.id, e.title, emb.embedding
    FROM embeddings emb
    JOIN entries e ON e.id = emb.entry_id
  `).all() as { id: string; title: string; embedding: Buffer }[];

  const similar: Array<{ id: string; title: string; similarity: number }> = [];

  for (const row of rows) {
    const entryEmbedding = bufferToEmbedding(row.embedding);
    const similarity = cosineSimilarity(queryEmbedding, entryEmbedding);
    if (similarity > 0.5) {
      similar.push({ id: row.id, title: row.title, similarity });
    }
  }

  similar.sort((a, b) => b.similarity - a.similarity);

  const isDuplicate = similar.length > 0 && similar[0].similarity > 0.85;
  const warning = isDuplicate
    ? `Very similar entry exists: "${similar[0].title}" (${(similar[0].similarity * 100).toFixed(0)}% similar). Consider updating it instead.`
    : similar.length > 0
      ? `Related entries found: ${similar.slice(0, 3).map(s => `"${s.title}" (${(s.similarity * 100).toFixed(0)}%)`).join(', ')}`
      : undefined;

  return { isDuplicate, similarEntries: similar.slice(0, 5), warning };
}

/**
 * Add related [[wikilinks]] to an existing entry's frontmatter.
 */
async function addRelatedLinks(
  filePath: string,
  relatedIds: string[]
): Promise<void> {
  const fileContent = await fs.readFile(filePath, 'utf-8');
  const parsed = matter(fileContent);

  const existingRelated: string[] = parsed.data.related || [];
  const newRelated = new Set(existingRelated);

  for (const id of relatedIds) {
    newRelated.add(`[[${id}]]`);
  }

  parsed.data.related = [...newRelated];
  const updated = matter.stringify(parsed.content, parsed.data);
  await fs.writeFile(filePath, updated, 'utf-8');
}

export async function createLesson(
  args: CreateLessonArgs,
  baseDir: string,
  searcher?: LessonSearcher
): Promise<{ success: boolean; path: string; message: string; dedup?: DedupResult }> {

  // Run dedup check
  const dedup = await checkDedup(args.content, args.title, baseDir);

  if (dedup.isDuplicate) {
    return {
      success: false,
      path: '',
      message: dedup.warning || 'Duplicate entry detected.',
      dedup,
    };
  }

  // Build lesson object
  const lesson: Partial<Lesson> = {
    id: args.id,
    title: args.title,
    visibility: args.visibility,
    tags: args.tags,
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
    relevance: args.relevance || 'medium',
    tokens: Math.ceil(args.content.length / 4),
  };

  // Detect category from tags (or use override)
  const category = args.category || detectCategory(lesson as Lesson);

  // Determine target directory
  const visibilityDir = args.visibility === 'private' ? 'lessons-private' : 'lessons';
  const targetDir = path.join(baseDir, visibilityDir, category);

  await fs.mkdir(targetDir, { recursive: true });

  const filename = `${sanitizeDirectoryName(args.id)}.md`;
  const filePath = path.join(targetDir, filename);

  // Check if file already exists
  try {
    await fs.access(filePath);
    return {
      success: false,
      path: filePath,
      message: `Lesson "${args.id}" already exists at ${filePath}. Use update_lesson to modify it.`,
    };
  } catch {
    // File doesn't exist, proceed
  }

  // Compute obsidian_tags
  const taxonomy = await loadTaxonomy(baseDir);
  const obsidian_tags = computeObsidianTags(args.tags, taxonomy?.valueHierarchy ?? {});

  // Compute related entries from dedup results
  const relatedIds = dedup.similarEntries
    .filter(s => s.similarity > 0.5)
    .map(s => s.id);

  // Format frontmatter
  const frontmatter: Record<string, any> = {
    id: lesson.id,
    title: lesson.title,
    type: 'lesson',
    tags: lesson.tags,
    obsidian_tags,
    created: lesson.created,
    updated: lesson.updated,
    relevance: lesson.relevance,
    tokens: lesson.tokens,
  };

  // Add related links if similar entries found
  if (relatedIds.length > 0) {
    frontmatter.related = relatedIds.map(id => `[[${id}]]`);
  }

  // Write file
  const fileContent = matter.stringify(args.content, frontmatter);
  await fs.writeFile(filePath, fileContent, 'utf-8');

  // Add backlinks to related entries (bidirectional)
  for (const relatedEntry of dedup.similarEntries.filter(s => s.similarity > 0.5)) {
    if (searcher) {
      const related = searcher.getById(relatedEntry.id);
      if (related?.sourcePath) {
        try {
          await addRelatedLinks(related.sourcePath, [args.id]);
        } catch (error) {
          console.error(`Failed to add backlink to ${relatedEntry.id}:`, error);
        }
      }
    }
  }

  const relativePath = filePath.replace(baseDir + '/', '');

  let message = `Lesson created successfully at ${relativePath}`;
  if (dedup.warning) {
    message += `\n\n${dedup.warning}`;
  }
  if (relatedIds.length > 0) {
    message += `\n\nLinked to ${relatedIds.length} related entries: ${relatedIds.join(', ')}`;
  }

  return {
    success: true,
    path: relativePath,
    message,
    dedup,
  };
}

export async function updateLesson(
  lessonId: string,
  newContent: string,
  updateType: 'append' | 'prepend' | 'replace',
  baseDir: string,
  searcher: any
): Promise<{ success: boolean; path: string; message: string }> {

  const lessons = searcher.searchAll({ query: lessonId });
  const lesson = lessons.find((l: Lesson) => l.id === lessonId);

  if (!lesson) {
    return {
      success: false,
      path: '',
      message: `Lesson "${lessonId}" not found`
    };
  }

  const fileContent = await fs.readFile(lesson.sourcePath, 'utf-8');
  const parsed = matter(fileContent);

  let updatedContent: string;
  switch (updateType) {
    case 'append':
      updatedContent = parsed.content + '\n\n' + newContent;
      break;
    case 'prepend':
      updatedContent = newContent + '\n\n' + parsed.content;
      break;
    case 'replace':
      updatedContent = newContent;
      break;
  }

  const updatedFrontmatter = {
    ...parsed.data,
    updated: new Date().toISOString(),
    tokens: Math.ceil(updatedContent.length / 4),
  };

  const updated = matter.stringify(updatedContent, updatedFrontmatter);
  await fs.writeFile(lesson.sourcePath, updated, 'utf-8');

  const relativePath = lesson.sourcePath.replace(baseDir + '/', '');

  return {
    success: true,
    path: relativePath,
    message: `Lesson updated successfully (${updateType})`
  };
}
