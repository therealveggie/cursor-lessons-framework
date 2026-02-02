import { Lesson } from '../types.js';

/**
 * Detects the directory category for a lesson based on its tags.
 * Uses the FIRST tag (highest priority) from the hierarchy:
 * component → flow → technology → type
 *
 * @param lesson - The lesson with tags
 * @returns Directory name (sanitized)
 */
export function detectCategory(lesson: Lesson): string {
  const tags = lesson.tags;

  // Priority order for directory naming
  const priorityOrder = ['component', 'flow', 'technology', 'type'];

  for (const category of priorityOrder) {
    const tagValue = tags[category];

    if (tagValue) {
      // Handle both single tags and arrays - take first element
      const firstTag = Array.isArray(tagValue) ? tagValue[0] : tagValue;

      if (firstTag) {
        return sanitizeDirectoryName(firstTag);
      }
    }
  }

  // Default to 'general' if no suitable tag found
  return 'general';
}

/**
 * Sanitizes a tag value to be a valid directory name.
 * Converts to lowercase and replaces spaces with hyphens.
 *
 * @param tag - The tag value to sanitize
 * @returns Sanitized directory name
 */
export function sanitizeDirectoryName(tag: string): string {
  return tag
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')           // Replace spaces with hyphens
    .replace(/[^a-z0-9-]/g, '')     // Remove special characters
    .replace(/-+/g, '-')            // Collapse multiple hyphens
    .replace(/^-|-$/g, '');         // Remove leading/trailing hyphens
}

/**
 * Gets all possible categories from a lesson's tags.
 * Returns array of all categories that could be used for filing.
 *
 * @param lesson - The lesson with tags
 * @returns Array of possible category names
 */
export function getAllPossibleCategories(lesson: Lesson): string[] {
  const categories = new Set<string>();

  const priorityOrder = ['component', 'flow', 'technology', 'type'];

  for (const category of priorityOrder) {
    const tagValue = lesson.tags[category];

    if (tagValue) {
      const tags = Array.isArray(tagValue) ? tagValue : [tagValue];
      tags.forEach(tag => {
        if (tag) {
          categories.add(sanitizeDirectoryName(tag));
        }
      });
    }
  }

  return Array.from(categories);
}

/**
 * Validates if a directory name is valid.
 *
 * @param dirName - Directory name to validate
 * @returns True if valid
 */
export function isValidDirectoryName(dirName: string): boolean {
  // Must be lowercase, alphanumeric with hyphens only
  return /^[a-z0-9-]+$/.test(dirName);
}
