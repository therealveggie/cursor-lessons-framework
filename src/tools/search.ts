import { SearchOptions } from '../types.js';
import { LessonSearcher } from '../indexer/searcher.js';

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
 * List all available tags
 */
export function listTags(searcher: LessonSearcher): string {
  const tags = searcher.getAllTags();

  if (tags.length === 0) {
    return 'No tags found in the lesson index.';
  }

  // Group tags by category (prefix before the first dot or colon)
  const tagsByCategory: Record<string, string[]> = {};

  tags.forEach(tag => {
    // Try to detect category from tag structure
    const match = tag.match(/^([^.:]+)[.:](.+)$/);
    if (match) {
      const category = match[1];
      if (!tagsByCategory[category]) {
        tagsByCategory[category] = [];
      }
      tagsByCategory[category].push(tag);
    } else {
      // No category detected, put in 'other'
      if (!tagsByCategory['other']) {
        tagsByCategory['other'] = [];
      }
      tagsByCategory['other'].push(tag);
    }
  });

  let output = `# Available Tags (${tags.length} total)\n\n`;

  // Sort categories
  const categories = Object.keys(tagsByCategory).sort();

  categories.forEach(category => {
    output += `## ${category}\n\n`;
    tagsByCategory[category].sort().forEach(tag => {
      output += `- ${tag}\n`;
    });
    output += '\n';
  });

  return output;
}
