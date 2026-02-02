import { LessonSearcher } from '../indexer/searcher.js';
import { IndexBuilder } from '../indexer/builder.js';
import { TagProposal } from '../types.js';
import {
  createLesson,
  updateLesson,
  mergeLessons,
  splitLesson,
  getLessonStats,
  suggestVisibility,
  extractTitle,
} from './lifecycle.js';
import {
  validateTags,
  applyTags,
  loadTagTaxonomy,
  getAllTags,
} from './tags.js';
import { detectCategory } from '../utils/category.js';

/**
 * Management functions that coordinate CRUD operations.
 * Claude Code provides all intelligent analysis and decisions.
 */

export interface CreateLessonArgs {
  content: string;
  title?: string;
  tags: TagProposal[];
  visibility?: 'shared' | 'private';
  category?: string;
  relevance?: 'high' | 'medium' | 'low';
  summary?: string;
}

export interface UpdateLessonArgs {
  lessonId: string;
  content: string;
  updateType?: 'append' | 'replace' | 'prepend';
}

export interface MergeLessonsArgs {
  lessonIds: string[];
  mergedContent: string;
  title: string;
  tags: TagProposal[];
  summary?: string;
  relevance?: 'high' | 'medium' | 'low';
}

export interface SplitLessonArgs {
  lessonId: string;
  sections: Array<{
    content: string;
    title: string;
    tags: TagProposal[];
    summary?: string;
  }>;
}

/**
 * Creates a new lesson with validation.
 *
 * @param args - Create lesson arguments
 * @returns Result with path and validation info
 */
export async function createLessonWithValidation(
  args: CreateLessonArgs
): Promise<{
  success: boolean;
  path?: string;
  errors: string[];
  warnings: string[];
}> {
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    // Load taxonomy for validation
    const taxonomy = await loadTagTaxonomy();

    // Validate tags
    const validation = validateTags(args.tags, taxonomy);
    errors.push(...validation.errors);
    warnings.push(...validation.warnings);

    if (!validation.valid) {
      return { success: false, errors, warnings };
    }

    // Apply tags
    const { tags, newTagsDetected } = applyTags(args.tags);

    if (newTagsDetected.length > 0) {
      warnings.push(`New tags will be created: ${newTagsDetected.join(', ')}`);
    }

    // Determine category from primary tag (priority 1)
    const category = args.category || detectCategory({ tags } as any);

    // Determine visibility
    const visibility = args.visibility || suggestVisibility(args.content).suggestion;

    // Extract title if not provided
    const title = args.title || extractTitle(args.content);

    // Create lesson
    const path = await createLesson(
      args.content,
      category,
      visibility,
      {
        title,
        tags,
        relevance: args.relevance || 'medium',
        summary: args.summary,
      }
    );

    return {
      success: true,
      path,
      errors,
      warnings,
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return { success: false, errors, warnings };
  }
}

/**
 * Updates an existing lesson.
 *
 * @param args - Update lesson arguments
 * @returns Result with updated path
 */
export async function updateLessonWithValidation(
  args: UpdateLessonArgs
): Promise<{
  success: boolean;
  path?: string;
  errors: string[];
  warnings: string[];
}> {
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    // Build index to find lesson
    const baseDir = process.cwd() + '/../scaleapi/.claude';
    const builder = new IndexBuilder(baseDir);
    const index = await builder.buildIndex();
    const searcher = new LessonSearcher(index);

    // Check if lesson exists
    const lesson = searcher.getById(args.lessonId);
    if (!lesson) {
      errors.push(`Lesson not found: ${args.lessonId}`);
      return { success: false, errors, warnings };
    }

    // Update lesson
    const path = await updateLesson(
      args.lessonId,
      args.content,
      args.updateType || 'append',
      searcher
    );

    return {
      success: true,
      path,
      errors,
      warnings,
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return { success: false, errors, warnings };
  }
}

/**
 * Merges multiple lessons into one.
 *
 * @param args - Merge lessons arguments
 * @returns Result with new lesson path
 */
export async function mergeLessonsWithValidation(
  args: MergeLessonsArgs
): Promise<{
  success: boolean;
  path?: string;
  archivedLessons: string[];
  errors: string[];
  warnings: string[];
}> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const archivedLessons: string[] = [];

  try {
    // Build index
    const baseDir = process.cwd() + '/../scaleapi/.claude';
    const builder = new IndexBuilder(baseDir);
    const index = await builder.buildIndex();
    const searcher = new LessonSearcher(index);

    // Validate tags
    const taxonomy = await loadTagTaxonomy();
    const validation = validateTags(args.tags, taxonomy);
    errors.push(...validation.errors);
    warnings.push(...validation.warnings);

    if (!validation.valid) {
      return { success: false, archivedLessons, errors, warnings };
    }

    // Apply tags
    const { tags } = applyTags(args.tags);

    // Merge lessons
    const path = await mergeLessons(
      args.lessonIds,
      args.mergedContent,
      {
        title: args.title,
        tags,
        relevance: args.relevance || 'high',
        summary: args.summary,
      },
      searcher
    );

    return {
      success: true,
      path,
      archivedLessons: args.lessonIds,
      errors,
      warnings,
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return { success: false, archivedLessons, errors, warnings };
  }
}

/**
 * Splits a lesson into multiple focused lessons.
 *
 * @param args - Split lesson arguments
 * @returns Result with new lesson paths
 */
export async function splitLessonWithValidation(
  args: SplitLessonArgs
): Promise<{
  success: boolean;
  paths: string[];
  archivedLesson?: string;
  errors: string[];
  warnings: string[];
}> {
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    // Build index
    const baseDir = process.cwd() + '/../scaleapi/.claude';
    const builder = new IndexBuilder(baseDir);
    const index = await builder.buildIndex();
    const searcher = new LessonSearcher(index);

    // Validate all section tags
    const taxonomy = await loadTagTaxonomy();

    for (let i = 0; i < args.sections.length; i++) {
      const section = args.sections[i];
      const validation = validateTags(section.tags, taxonomy);

      if (!validation.valid) {
        errors.push(`Section ${i + 1} (${section.title}): ${validation.errors.join(', ')}`);
      }

      warnings.push(...validation.warnings.map(w => `Section ${i + 1}: ${w}`));
    }

    if (errors.length > 0) {
      return { success: false, paths: [], errors, warnings };
    }

    // Convert tag proposals to tags for each section
    const sections = args.sections.map(section => {
      const { tags } = applyTags(section.tags);
      return {
        content: section.content,
        title: section.title,
        tags,
        summary: section.summary,
      };
    });

    // Split lesson
    const paths = await splitLesson(args.lessonId, sections, searcher);

    return {
      success: true,
      paths,
      archivedLesson: args.lessonId,
      errors,
      warnings,
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return { success: false, paths: [], errors, warnings };
  }
}

/**
 * Gets detailed information about a lesson.
 *
 * @param lessonId - Lesson ID
 * @returns Lesson stats and info
 */
export async function getLessonInfo(lessonId: string): Promise<{
  found: boolean;
  stats?: ReturnType<typeof getLessonStats>;
  errors: string[];
}> {
  const errors: string[] = [];

  try {
    // Build index
    const baseDir = process.cwd() + '/../scaleapi/.claude';
    const builder = new IndexBuilder(baseDir);
    const index = await builder.buildIndex();
    const searcher = new LessonSearcher(index);

    const stats = getLessonStats(lessonId, searcher);

    if (!stats) {
      errors.push(`Lesson not found: ${lessonId}`);
      return { found: false, errors };
    }

    return {
      found: true,
      stats,
      errors,
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return { found: false, errors };
  }
}
