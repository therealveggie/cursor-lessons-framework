import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { Lesson } from '../types.js';
import { detectCategory, sanitizeDirectoryName } from '../utils/category.js';

export interface CreateLessonArgs {
  id: string;
  title: string;
  content: string;
  tags: Record<string, string | string[]>;
  visibility: 'shared' | 'private';
  relevance?: 'high' | 'medium' | 'low';
  category?: string; // Optional override
}

export async function createLesson(
  args: CreateLessonArgs,
  baseDir: string
): Promise<{ success: boolean; path: string; message: string }> {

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

  // Ensure directory exists
  await fs.mkdir(targetDir, { recursive: true });

  // Create file path
  const filename = `${sanitizeDirectoryName(args.id)}.md`;
  const filePath = path.join(targetDir, filename);

  // Check if file already exists
  try {
    await fs.access(filePath);
    return {
      success: false,
      path: filePath,
      message: `Lesson "${args.id}" already exists at ${filePath}. Use update_lesson to modify it.`
    };
  } catch {
    // File doesn't exist, proceed with creation
  }

  // Format frontmatter
  const frontmatter = {
    id: lesson.id,
    title: lesson.title,
    ...lesson.tags,
    created: lesson.created,
    updated: lesson.updated,
    relevance: lesson.relevance,
    tokens: lesson.tokens,
  };

  // Write file
  const fileContent = matter.stringify(args.content, frontmatter);
  await fs.writeFile(filePath, fileContent, 'utf-8');

  const relativePath = filePath.replace(baseDir + '/', '');

  return {
    success: true,
    path: relativePath,
    message: `Lesson created successfully at ${relativePath}`
  };
}

export async function updateLesson(
  lessonId: string,
  newContent: string,
  updateType: 'append' | 'prepend' | 'replace',
  baseDir: string,
  searcher: any
): Promise<{ success: boolean; path: string; message: string }> {

  // Find the lesson
  const lessons = searcher.searchAll({ query: lessonId });
  const lesson = lessons.find((l: Lesson) => l.id === lessonId);

  if (!lesson) {
    return {
      success: false,
      path: '',
      message: `Lesson "${lessonId}" not found`
    };
  }

  // Read existing file
  const fileContent = await fs.readFile(lesson.sourcePath, 'utf-8');
  const parsed = matter(fileContent);

  // Update content based on type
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

  // Update metadata
  const updatedFrontmatter = {
    ...parsed.data,
    updated: new Date().toISOString(),
    tokens: Math.ceil(updatedContent.length / 4),
  };

  // Write updated file
  const updated = matter.stringify(updatedContent, updatedFrontmatter);
  await fs.writeFile(lesson.sourcePath, updated, 'utf-8');

  const relativePath = lesson.sourcePath.replace(baseDir + '/', '');

  return {
    success: true,
    path: relativePath,
    message: `Lesson updated successfully (${updateType})`
  };
}
