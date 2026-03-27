import { SearchOptions } from '../types.js';
import { LessonSearcher } from '../indexer/searcher.js';
import { loadTaxonomy } from '../utils/taxonomy.js';

export interface SearchArgs {
  query?: string;
  tags?: string[];
  visibility?: 'shared' | 'private';
  maxResults?: number;
  includeContent?: boolean;
}

/**
 * Search lessons and format results
 */
export function searchLessons(
  args: SearchArgs,
  searcher: LessonSearcher
): string {
  const { includeContent = false, ...searchOptions } = args;

  const results = searcher.search(searchOptions as SearchOptions);

  if (results.length === 0) {
    return 'No lessons found matching your search criteria.';
  }

  let output = `# Search Results (${results.length} found)\n\n`;

  results.forEach((lesson, index) => {
    output += `## ${index + 1}. ${lesson.title}\n\n`;
    output += `**ID:** ${lesson.id}\n`;
    output += `**Visibility:** ${lesson.visibility}\n`;
    output += `**Path:** ${lesson.sourcePath}\n`;
    output += `**Tags:** ${JSON.stringify(lesson.tags, null, 2)}\n`;
    output += `**Relevance:** ${lesson.relevance}\n`;
    output += `**Updated:** ${lesson.updated}\n`;

    if (lesson.summary) {
      output += `**Summary:** ${lesson.summary}\n`;
    }

    if (includeContent) {
      output += `\n### Content\n\n${lesson.content}\n`;
    }

    output += '\n---\n\n';
  });

  return output;
}

/**
 * Get a specific lesson by ID
 */
export function getLesson(lessonId: string, searcher: LessonSearcher): string {
  const lesson = searcher.getById(lessonId);

  if (!lesson) {
    return `Lesson with ID '${lessonId}' not found.`;
  }

  let output = `# ${lesson.title}\n\n`;
  output += `**ID:** ${lesson.id}\n`;
  output += `**Visibility:** ${lesson.visibility}\n`;
  output += `**Path:** ${lesson.sourcePath}\n`;
  output += `**Tags:** ${JSON.stringify(lesson.tags, null, 2)}\n`;
  output += `**Relevance:** ${lesson.relevance}\n`;
  output += `**Created:** ${lesson.created}\n`;
  output += `**Updated:** ${lesson.updated}\n`;
  output += `**Tokens:** ${lesson.tokens}\n\n`;

  if (lesson.summary) {
    output += `## Summary\n\n${lesson.summary}\n\n`;
  }

  if (lesson.changelog && lesson.changelog.length > 0) {
    output += `## Changelog\n\n`;
    lesson.changelog.forEach(entry => {
      output += `- **${entry.date}:** ${entry.change}\n`;
    });
    output += '\n';
  }

  if (lesson.mergedFrom && lesson.mergedFrom.length > 0) {
    output += `## Merged From\n\n`;
    lesson.mergedFrom.forEach(id => {
      output += `- ${id}\n`;
    });
    output += '\n';
  }

  if (lesson.splitFrom) {
    output += `## Split From\n\n${lesson.splitFrom}\n\n`;
  }

  output += `## Content\n\n${lesson.content}\n`;

  return output;
}

/**
 * List all available tags, showing the value hierarchy as a tree.
 */
export async function listTags(searcher: LessonSearcher, baseDir?: string): Promise<string> {
  const tags = searcher.getAllTags();

  if (tags.length === 0) {
    return 'No tags found in the lesson index.';
  }

  // Load taxonomy for hierarchy info
  const taxonomy = baseDir ? await loadTaxonomy(baseDir) : null;
  const valueHierarchy = taxonomy?.valueHierarchy ?? {};

  // Get tag counts from SQLite
  const tagCounts = searcher.getTagCounts();

  // Identify which tags are children in the hierarchy
  const allChildren = new Set(Object.values(valueHierarchy).flat());

  let output = `# Available Tags (${tags.length} total)\n\n`;

  if (Object.keys(valueHierarchy).length > 0) {
    output += `## Hierarchy\n\n`;
    const topLevel = tags.filter(tag => !allChildren.has(tag)).sort();
    topLevel.forEach(tag => {
      const count = tagCounts[tag] ?? 0;
      output += `- **${tag}** (${count} lessons)\n`;
      const children = (valueHierarchy[tag] || []).filter(c => tags.includes(c));
      children.forEach(child => {
        const childCount = tagCounts[child] ?? 0;
        output += `  - ${child} (${childCount} lessons)\n`;
      });
    });
  } else {
    tags.sort().forEach(tag => {
      output += `- ${tag}\n`;
    });
  }

  return output;
}
