import { LessonSearcher } from '../indexer/searcher.js';
import { Lesson } from '../types.js';

export interface LessonSuggestion {
  lesson: Lesson;
  matchedKeywords: string[];
  matchScore: number;
}

/**
 * Simple keyword extraction and matching for lesson suggestions.
 * Claude Code provides the intelligence for analyzing context and relevance.
 */

/**
 * Extracts keywords from context text.
 * Uses basic heuristics: common words filtered out, extracts technical terms.
 *
 * @param context - Context text to extract keywords from
 * @returns Array of extracted keywords
 */
export function extractKeywords(context: string): string[] {
  // Convert to lowercase and split into words
  const words = context.toLowerCase().match(/\b[a-z][a-z0-9_-]*\b/gi) || [];

  // Common words to filter out
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
    'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could',
    'may', 'might', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she',
    'it', 'we', 'they', 'what', 'which', 'who', 'when', 'where', 'why', 'how',
    'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such',
    'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'about'
  ]);

  // Filter and deduplicate
  const keywords = [...new Set(
    words
      .filter(word => word.length > 2) // At least 3 chars
      .filter(word => !stopWords.has(word))
      .filter(word => !/^\d+$/.test(word)) // Not just numbers
  )];

  return keywords;
}

/**
 * Finds lessons that match the given keywords.
 *
 * @param keywords - Keywords to match
 * @param searcher - Lesson searcher instance
 * @param maxResults - Maximum number of results to return
 * @returns Array of lesson suggestions with match info
 */
export function findLessonsByKeywords(
  keywords: string[],
  searcher: LessonSearcher,
  maxResults: number = 10
): LessonSuggestion[] {
  if (keywords.length === 0) {
    return [];
  }

  // Track lessons and their match scores
  const lessonMatches = new Map<string, { lesson: Lesson; keywords: Set<string>; score: number }>();

  // Search for each keyword
  keywords.forEach(keyword => {
    const results = searcher.search({ query: keyword, maxResults: 20 });

    results.forEach(lesson => {
      if (!lessonMatches.has(lesson.id)) {
        lessonMatches.set(lesson.id, {
          lesson,
          keywords: new Set(),
          score: 0,
        });
      }

      const match = lessonMatches.get(lesson.id)!;
      match.keywords.add(keyword);
      match.score += 1; // Simple count-based scoring
    });
  });

  // Convert to suggestions array
  const suggestions: LessonSuggestion[] = Array.from(lessonMatches.values()).map(match => ({
    lesson: match.lesson,
    matchedKeywords: Array.from(match.keywords),
    matchScore: match.score / keywords.length, // Normalize by keyword count
  }));

  // Sort by match score (descending) and limit results
  return suggestions
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, maxResults);
}

/**
 * Suggests lessons based on context using simple keyword matching.
 * Claude Code should analyze context and determine relevance.
 *
 * @param context - User context (problem, question, or task)
 * @param searcher - Lesson searcher instance
 * @param maxSuggestions - Maximum number of suggestions to return
 * @returns Array of lesson suggestions
 */
export function suggestLessons(
  context: string,
  searcher: LessonSearcher,
  maxSuggestions: number = 5
): LessonSuggestion[] {
  // Extract keywords from context
  const keywords = extractKeywords(context);

  // Find matching lessons
  const suggestions = findLessonsByKeywords(keywords, searcher, maxSuggestions * 2);

  // Return top suggestions
  return suggestions.slice(0, maxSuggestions);
}

/**
 * Searches for lessons matching specific tags.
 *
 * @param tags - Tags to match
 * @param searcher - Lesson searcher instance
 * @param maxResults - Maximum number of results
 * @returns Array of matching lessons
 */
export function findLessonsByTags(
  tags: string[],
  searcher: LessonSearcher,
  maxResults: number = 10
): Lesson[] {
  if (tags.length === 0) {
    return [];
  }

  return searcher.search({ tags, maxResults });
}

/**
 * Searches for lessons by category.
 *
 * @param category - Category to search
 * @param searcher - Lesson searcher instance
 * @param maxResults - Maximum number of results
 * @returns Array of matching lessons
 */
export function findLessonsByCategory(
  category: string,
  searcher: LessonSearcher,
  maxResults: number = 10
): Lesson[] {
  // Search by directory structure (category is the directory name)
  return searcher.search({ query: '', maxResults }).filter(lesson => {
    // Check if lesson's sourcePath includes the category
    return lesson.sourcePath.includes(`/${category}/`);
  }).slice(0, maxResults);
}

/**
 * Format suggestions as markdown for display.
 *
 * @param suggestions - Lesson suggestions to format
 * @returns Formatted markdown string
 */
export function formatSuggestions(suggestions: LessonSuggestion[]): string {
  if (suggestions.length === 0) {
    return 'No relevant lessons found for the given context.';
  }

  let output = `# Lesson Suggestions (${suggestions.length} found)\n\n`;

  suggestions.forEach((suggestion, index) => {
    output += `## ${index + 1}. ${suggestion.lesson.title}\n\n`;
    output += `**ID:** ${suggestion.lesson.id}\n`;
    output += `**Match Score:** ${(suggestion.matchScore * 100).toFixed(1)}%\n`;
    output += `**Matched Keywords:** ${suggestion.matchedKeywords.join(', ')}\n`;
    output += `**Path:** ${suggestion.lesson.sourcePath}\n`;
    output += `**Tags:** ${JSON.stringify(suggestion.lesson.tags)}\n`;
    output += `**Relevance:** ${suggestion.lesson.relevance}\n\n`;

    if (suggestion.lesson.summary) {
      output += `**Summary:** ${suggestion.lesson.summary}\n\n`;
    }

    output += '---\n\n';
  });

  return output;
}

/**
 * Gets statistics about keyword matches across all lessons.
 *
 * @param keywords - Keywords to analyze
 * @param searcher - Lesson searcher instance
 * @returns Statistics about keyword usage
 */
export function getKeywordStats(
  keywords: string[],
  searcher: LessonSearcher
): {
  totalMatches: number;
  keywordFrequency: Record<string, number>;
  topKeywords: Array<{ keyword: string; count: number }>;
} {
  const keywordFrequency: Record<string, number> = {};
  let totalMatches = 0;

  keywords.forEach(keyword => {
    const results = searcher.search({ query: keyword, maxResults: 100 });
    const count = results.length;

    keywordFrequency[keyword] = count;
    totalMatches += count;
  });

  // Sort keywords by frequency
  const topKeywords = Object.entries(keywordFrequency)
    .map(([keyword, count]) => ({ keyword, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalMatches,
    keywordFrequency,
    topKeywords,
  };
}
