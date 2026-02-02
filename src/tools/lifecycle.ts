import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import {
  Lesson,
  LessonMetadata,
} from '../types.js';
import { LessonSearcher } from '../indexer/searcher.js';
import { detectCategory } from '../utils/category.js';

/**
 * Simple CRUD operations for lessons.
 * Claude Code provides intelligence for decisions like create/update/merge/split.
 */

const MAX_LESSON_TOKENS = 2000;

/**
 * Creates a new lesson file.
 *
 * @param content - Lesson content (markdown)
 * @param targetDir - Directory category (from primary tag)
 * @param visibility - 'shared' or 'private'
 * @param metadata - Lesson metadata (title, tags, etc.)
 * @returns Path to created lesson file
 */
export async function createLesson(
  content: string,
  targetDir: string,
  visibility: 'shared' | 'private',
  metadata: {
    title: string;
    tags: Record<string, string | string[]>;
    relevance?: 'high' | 'medium' | 'low';
    summary?: string;
  }
): Promise<string> {
  const baseDir = path.join(
    process.cwd(),
    '..',
    'scaleapi',
    '.claude',
    visibility === 'shared' ? 'lessons' : 'lessons-private'
  );

  // Create category directory if it doesn't exist
  const categoryDir = path.join(baseDir, targetDir);
  await fs.mkdir(categoryDir, { recursive: true });

  // Generate lesson ID from title
  const lessonId = generateLessonId(metadata.title);

  // Build frontmatter
  const frontmatter = {
    id: lessonId,
    title: metadata.title,
    tags: metadata.tags,
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
    relevance: metadata.relevance || 'medium',
    tokens: estimateTokens(content),
    ...(metadata.summary && { summary: metadata.summary }),
  };

  // Create markdown with frontmatter
  const lessonContent = matter.stringify(content, frontmatter);

  // Write file
  const filePath = path.join(categoryDir, `${lessonId}.md`);
  await fs.writeFile(filePath, lessonContent, 'utf-8');

  console.log(`Created lesson: ${filePath}`);
  return filePath;
}

/**
 * Updates an existing lesson with new content.
 *
 * @param lessonId - ID of lesson to update
 * @param newContent - New content to add
 * @param updateType - How to integrate the content
 * @param searcher - Lesson searcher to find lesson
 * @returns Path to updated lesson
 */
export async function updateLesson(
  lessonId: string,
  newContent: string,
  updateType: 'append' | 'replace' | 'prepend',
  searcher: LessonSearcher
): Promise<string> {
  // Find existing lesson
  const lesson = searcher.getById(lessonId);
  if (!lesson) {
    throw new Error(`Lesson not found: ${lessonId}`);
  }

  // Read current file
  const fileContent = await fs.readFile(lesson.sourcePath, 'utf-8');
  const { data: frontmatter, content: existingContent } = matter(fileContent);

  let updatedContent: string;

  switch (updateType) {
    case 'append':
      updatedContent = `${existingContent}\n\n## Additional Details\n\n${newContent}`;
      break;

    case 'prepend':
      updatedContent = `${newContent}\n\n---\n\n${existingContent}`;
      break;

    case 'replace':
      updatedContent = newContent;
      break;

    default:
      throw new Error(`Unknown update type: ${updateType}`);
  }

  // Update frontmatter
  const updatedFrontmatter = {
    ...frontmatter,
    updated: new Date().toISOString(),
    tokens: estimateTokens(updatedContent),
    changelog: [
      ...(frontmatter.changelog || []),
      {
        date: new Date().toISOString(),
        change: `${updateType} update with new content`,
      },
    ],
  };

  // Write updated file
  const updatedFileContent = matter.stringify(
    updatedContent,
    updatedFrontmatter
  );
  await fs.writeFile(lesson.sourcePath, updatedFileContent, 'utf-8');

  console.log(`Updated lesson: ${lesson.sourcePath}`);
  return lesson.sourcePath;
}

/**
 * Gets a lesson by ID.
 *
 * @param lessonId - ID of lesson to retrieve
 * @param searcher - Lesson searcher
 * @returns Lesson object or null if not found
 */
export function getLesson(
  lessonId: string,
  searcher: LessonSearcher
): Lesson | null {
  return searcher.getById(lessonId) || null;
}

/**
 * Archives a lesson (moves to archive, doesn't delete).
 *
 * @param lessonId - ID of lesson to archive
 * @param reason - Reason for archiving
 * @param searcher - Lesson searcher
 * @returns Path to archived lesson
 */
export async function archiveLesson(
  lessonId: string,
  reason: string,
  searcher: LessonSearcher
): Promise<string> {
  const lesson = searcher.getById(lessonId);
  if (!lesson) {
    throw new Error(`Lesson not found: ${lessonId}`);
  }

  // Create archive directory
  const archiveDir = path.join(
    path.dirname(lesson.sourcePath),
    '..',
    'archive'
  );
  await fs.mkdir(archiveDir, { recursive: true });

  // Add archive metadata to frontmatter
  const fileContent = await fs.readFile(lesson.sourcePath, 'utf-8');
  const { data: frontmatter, content } = matter(fileContent);

  const archivedFrontmatter = {
    ...frontmatter,
    archived: new Date().toISOString(),
    archiveReason: reason,
  };

  const archivedContent = matter.stringify(content, archivedFrontmatter);

  // Move to archive
  const archivePath = path.join(archiveDir, path.basename(lesson.sourcePath));
  await fs.writeFile(archivePath, archivedContent, 'utf-8');
  await fs.unlink(lesson.sourcePath);

  console.log(`Archived lesson: ${lesson.sourcePath} → ${archivePath}`);
  return archivePath;
}

/**
 * Gets lesson statistics (token count, tags, etc.).
 *
 * @param lessonId - ID of lesson
 * @param searcher - Lesson searcher
 * @returns Lesson statistics
 */
export function getLessonStats(
  lessonId: string,
  searcher: LessonSearcher
): {
  id: string;
  title: string;
  tokens: number;
  tags: Record<string, string | string[]>;
  created: string;
  updated: string;
  relevance: string;
  isBroad: boolean;
  category: string;
} | null {
  const lesson = searcher.getById(lessonId);
  if (!lesson) {
    return null;
  }

  return {
    id: lesson.id,
    title: lesson.title,
    tokens: lesson.tokens,
    tags: lesson.tags,
    created: lesson.created,
    updated: lesson.updated,
    relevance: lesson.relevance,
    isBroad: lesson.tokens > MAX_LESSON_TOKENS,
    category: detectCategory(lesson),
  };
}

/**
 * Merges content from multiple lessons into a single new lesson.
 * Note: This creates a new lesson and archives the old ones.
 *
 * @param lessonIds - IDs of lessons to merge
 * @param mergedContent - The merged content (Claude Code provides this)
 * @param metadata - Metadata for the new merged lesson
 * @param searcher - Lesson searcher
 * @returns Path to new merged lesson
 */
export async function mergeLessons(
  lessonIds: string[],
  mergedContent: string,
  metadata: {
    title: string;
    tags: Record<string, string | string[]>;
    relevance?: 'high' | 'medium' | 'low';
    summary?: string;
  },
  searcher: LessonSearcher
): Promise<string> {
  if (lessonIds.length < 2) {
    throw new Error('Need at least 2 lessons to merge');
  }

  // Find all lessons
  const lessons = lessonIds
    .map(id => searcher.getById(id))
    .filter(Boolean) as Lesson[];

  if (lessons.length !== lessonIds.length) {
    throw new Error('Some lessons not found');
  }

  // Determine category and visibility from first lesson
  const primaryLesson = lessons[0];
  const category = detectCategory(primaryLesson);
  const visibility = primaryLesson.visibility;

  // Create merged lesson
  const mergedPath = await createLesson(
    mergedContent,
    category,
    visibility,
    metadata
  );

  // Archive old lessons
  for (const lesson of lessons) {
    await archiveLesson(
      lesson.id,
      `Merged into ${path.basename(mergedPath, '.md')}`,
      searcher
    );
  }

  console.log(`Merged ${lessons.length} lessons into: ${mergedPath}`);
  return mergedPath;
}

/**
 * Splits a lesson into multiple focused lessons.
 * Note: This creates new lessons and archives the old one.
 *
 * @param lessonId - ID of lesson to split
 * @param sections - New lesson sections (Claude Code provides these)
 * @param searcher - Lesson searcher
 * @returns Paths to new lessons created
 */
export async function splitLesson(
  lessonId: string,
  sections: Array<{
    content: string;
    title: string;
    tags: Record<string, string | string[]>;
    summary?: string;
  }>,
  searcher: LessonSearcher
): Promise<string[]> {
  // Find lesson
  const lesson = searcher.getById(lessonId);
  if (!lesson) {
    throw new Error(`Lesson not found: ${lessonId}`);
  }

  const newLessonPaths: string[] = [];

  // Create new focused lessons
  for (const section of sections) {
    const category = detectCategory({ ...lesson, tags: section.tags });
    const newPath = await createLesson(
      section.content,
      category,
      lesson.visibility,
      {
        title: section.title,
        tags: section.tags,
        relevance: 'high',
        summary: section.summary,
      }
    );
    newLessonPaths.push(newPath);
  }

  // Archive original lesson
  await archiveLesson(
    lessonId,
    `Split into ${sections.length} focused lessons`,
    searcher
  );

  console.log(`Split lesson into ${newLessonPaths.length} focused lessons`);
  return newLessonPaths;
}

/**
 * Moves a lesson to a different category (directory).
 *
 * @param lessonId - ID of lesson to move
 * @param newCategory - New category directory
 * @param searcher - Lesson searcher
 * @returns New path to lesson
 */
export async function moveLesson(
  lessonId: string,
  newCategory: string,
  searcher: LessonSearcher
): Promise<string> {
  const lesson = searcher.getById(lessonId);
  if (!lesson) {
    throw new Error(`Lesson not found: ${lessonId}`);
  }

  // Determine new directory
  const visibility = lesson.visibility;
  const baseDir = path.join(
    process.cwd(),
    '..',
    'scaleapi',
    '.claude',
    visibility === 'shared' ? 'lessons' : 'lessons-private'
  );

  const newCategoryDir = path.join(baseDir, newCategory);
  await fs.mkdir(newCategoryDir, { recursive: true });

  // New file path
  const newPath = path.join(newCategoryDir, path.basename(lesson.sourcePath));

  // Read and update frontmatter
  const fileContent = await fs.readFile(lesson.sourcePath, 'utf-8');
  const { data: frontmatter, content } = matter(fileContent);

  const updatedFrontmatter = {
    ...frontmatter,
    updated: new Date().toISOString(),
    changelog: [
      ...(frontmatter.changelog || []),
      {
        date: new Date().toISOString(),
        change: `Moved to category: ${newCategory}`,
      },
    ],
  };

  const updatedContent = matter.stringify(content, updatedFrontmatter);

  // Move file
  await fs.writeFile(newPath, updatedContent, 'utf-8');
  await fs.unlink(lesson.sourcePath);

  console.log(`Moved lesson: ${lesson.sourcePath} → ${newPath}`);
  return newPath;
}

/**
 * Determines visibility for content based on simple pattern matching.
 * Claude Code should make the final decision.
 *
 * @param content - Lesson content
 * @returns Suggested visibility
 */
export function suggestVisibility(content: string): {
  suggestion: 'shared' | 'private';
  confidence: 'high' | 'medium' | 'low';
  reasons: string[];
} {
  const privatePatterns = [
    /my machine/i,
    /personal/i,
    /experiment/i,
    /temp/i,
    /local setup/i,
    /hack/i,
    /workaround/i,
    /quick fix/i,
    /just for me/i,
    /dev environment/i,
  ];

  const sharedPatterns = [
    /performance/i,
    /optimization/i,
    /bug fix/i,
    /pattern/i,
    /best practice/i,
    /team/i,
    /production/i,
    /deployment/i,
    /architecture/i,
    /design/i,
  ];

  const privateMatches = privatePatterns.filter(p => p.test(content));
  const sharedMatches = sharedPatterns.filter(p => p.test(content));

  const reasons: string[] = [];

  if (privateMatches.length > 0) {
    reasons.push(`Contains ${privateMatches.length} private indicator(s)`);
  }

  if (sharedMatches.length > 0) {
    reasons.push(`Contains ${sharedMatches.length} shared value indicator(s)`);
  }

  // Determine suggestion
  if (privateMatches.length > sharedMatches.length) {
    return {
      suggestion: 'private',
      confidence: privateMatches.length > 2 ? 'high' : 'medium',
      reasons,
    };
  }

  if (sharedMatches.length > 0) {
    return {
      suggestion: 'shared',
      confidence: sharedMatches.length > 2 ? 'high' : 'medium',
      reasons,
    };
  }

  // Default to shared when ambiguous
  return {
    suggestion: 'shared',
    confidence: 'low',
    reasons: ['No clear indicators, defaulting to shared for team benefit'],
  };
}

/**
 * Compares two lessons for potential overlap or similarity.
 * Returns basic metrics - Claude Code should interpret them.
 *
 * @param lessonId1 - First lesson ID
 * @param lessonId2 - Second lesson ID
 * @param searcher - Lesson searcher
 * @returns Comparison metrics
 */
export function compareLessons(
  lessonId1: string,
  lessonId2: string,
  searcher: LessonSearcher
): {
  lesson1: { id: string; title: string; tokens: number };
  lesson2: { id: string; title: string; tokens: number };
  sharedTags: string[];
  combinedTokens: number;
  wouldBeTooLarge: boolean;
} | null {
  const lesson1 = searcher.getById(lessonId1);
  const lesson2 = searcher.getById(lessonId2);

  if (!lesson1 || !lesson2) {
    return null;
  }

  // Find shared tags
  const tags1 = Object.entries(lesson1.tags).flatMap(([cat, val]) =>
    Array.isArray(val) ? val.map(v => `${cat}:${v}`) : [`${cat}:${val}`]
  );
  const tags2 = Object.entries(lesson2.tags).flatMap(([cat, val]) =>
    Array.isArray(val) ? val.map(v => `${cat}:${v}`) : [`${cat}:${val}`]
  );

  const sharedTags = tags1.filter(t => tags2.includes(t));
  const combinedTokens = lesson1.tokens + lesson2.tokens;

  return {
    lesson1: { id: lesson1.id, title: lesson1.title, tokens: lesson1.tokens },
    lesson2: { id: lesson2.id, title: lesson2.title, tokens: lesson2.tokens },
    sharedTags,
    combinedTokens,
    wouldBeTooLarge: combinedTokens > MAX_LESSON_TOKENS,
  };
}

// Helper functions

function generateLessonId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 50);
}

function estimateTokens(content: string): number {
  // Rough estimate: 1 token ≈ 4 characters
  return Math.ceil(content.length / 4);
}

/**
 * Extracts a title from content if not provided.
 *
 * @param content - Lesson content
 * @returns Extracted title
 */
export function extractTitle(content: string): string {
  // Try to find markdown heading
  const headingMatch = content.match(/^#\s+(.+)$/m);
  if (headingMatch) {
    return headingMatch[1].trim();
  }

  // Try first sentence
  const firstSentence = content.split(/[.!?]/)[0].trim();
  if (firstSentence.length > 10 && firstSentence.length < 100) {
    return firstSentence;
  }

  // Fallback: first 50 chars
  return content.substring(0, 50).trim() + '...';
}
