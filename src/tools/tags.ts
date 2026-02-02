import fs from 'fs/promises';
import path from 'path';
import { TagProposal, TagTaxonomy } from '../types.js';

/**
 * Helper functions for tag management.
 * Claude Code provides the intelligence for tag proposal and prioritization.
 */

/**
 * Finds similar existing tags that might be duplicates.
 *
 * @param newTag - New tag value to check
 * @param taxonomy - Tag taxonomy
 * @param category - Category to search within
 * @param threshold - Similarity threshold (0-1)
 * @returns Array of similar tags with similarity scores
 */
export function findSimilarTags(
  newTag: string,
  taxonomy: TagTaxonomy,
  category: string,
  threshold: number = 0.85
): Array<{ tag: string; similarity: number }> {
  const categoryConfig = taxonomy.hierarchy[category];
  if (!categoryConfig) {
    return [];
  }

  const existingValues = categoryConfig.values;
  const similarTags: Array<{ tag: string; similarity: number }> = [];

  for (const existing of existingValues) {
    const similarity = calculateStringSimilarity(
      newTag.toLowerCase(),
      existing.toLowerCase()
    );

    if (similarity >= threshold) {
      similarTags.push({ tag: existing, similarity });
    }
  }

  return similarTags.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Validates tag proposals against the taxonomy.
 *
 * @param proposals - Tag proposals to validate
 * @param taxonomy - Tag taxonomy
 * @returns Validation result with errors and warnings
 */
export function validateTags(
  proposals: TagProposal[],
  taxonomy: TagTaxonomy
): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Check that we have exactly one priority 1 tag
  const priority1Tags = proposals.filter(p => p.priority === 1);
  if (priority1Tags.length === 0) {
    errors.push('Must have exactly one priority 1 tag (primary category)');
  } else if (priority1Tags.length > 1) {
    errors.push(`Found ${priority1Tags.length} priority 1 tags, expected exactly one`);
  }

  // Validate each proposal
  for (const proposal of proposals) {
    // Check category exists
    if (!taxonomy.hierarchy[proposal.category]) {
      errors.push(`Unknown category: ${proposal.category}`);
      continue;
    }

    const categoryConfig = taxonomy.hierarchy[proposal.category];

    // Check if value is valid
    if (!categoryConfig.allowDynamic && !categoryConfig.values.includes(proposal.value)) {
      errors.push(
        `Tag "${proposal.value}" not found in category "${proposal.category}" (dynamic values not allowed)`
      );
    }

    // Warn if creating new tag in dynamic category
    if (categoryConfig.allowDynamic && !categoryConfig.values.includes(proposal.value)) {
      warnings.push(
        `Will create new tag "${proposal.value}" in category "${proposal.category}"`
      );
    }

    // Validate priority
    if (![1, 2, 3].includes(proposal.priority)) {
      errors.push(`Invalid priority ${proposal.priority} for tag ${proposal.category}:${proposal.value}`);
    }

    // Validate confidence
    if (proposal.confidence < 0 || proposal.confidence > 1) {
      errors.push(`Invalid confidence ${proposal.confidence} for tag ${proposal.category}:${proposal.value}`);
    }

    // Check for similar existing tags
    const similar = findSimilarTags(proposal.value, taxonomy, proposal.category, 0.85);
    if (similar.length > 0) {
      warnings.push(
        `Tag "${proposal.value}" is similar to existing: ${similar.map(s => `${s.tag} (${Math.round(s.similarity * 100)}%)`).join(', ')}`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Sorts tag proposals by priority (lower number first), then by confidence.
 *
 * @param proposals - Tag proposals to sort
 * @returns Sorted proposals
 */
export function sortTagsByPriority(proposals: TagProposal[]): TagProposal[] {
  return [...proposals].sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    // Higher confidence first within same priority
    return b.confidence - a.confidence;
  });
}

/**
 * Applies tags to a lesson, handling deduplication and formatting.
 *
 * @param proposals - Tag proposals to apply
 * @param similarityThreshold - Threshold for considering tags similar (0-1)
 * @returns Object with applied tags and list of new tags that would be created
 */
export function applyTags(
  proposals: TagProposal[],
  similarityThreshold: number = 0.85
): {
  tags: Record<string, string | string[]>;
  newTagsDetected: string[];
} {
  // Sort proposals by priority
  const sortedProposals = sortTagsByPriority(proposals);

  // Deduplicate using similarity threshold
  const deduplicatedProposals = deduplicateProposals(
    sortedProposals,
    similarityThreshold
  );

  // Group by category
  const tagsByCategory: Record<string, string[]> = {};
  const newTagsDetected: string[] = [];

  for (const proposal of deduplicatedProposals) {
    const { category, value } = proposal;

    // Track if this would be a new tag (caller should check taxonomy)
    if (proposal.similarExisting && proposal.similarExisting.length === 0) {
      newTagsDetected.push(`${category}:${value}`);
    }

    // Add to category group
    if (!tagsByCategory[category]) {
      tagsByCategory[category] = [];
    }
    tagsByCategory[category].push(value);
  }

  // Convert to final tag structure
  const tags: Record<string, string | string[]> = {};
  for (const [category, values] of Object.entries(tagsByCategory)) {
    // Store as single value if only one, array if multiple
    tags[category] = values.length === 1 ? values[0] : values;
  }

  return { tags, newTagsDetected };
}

/**
 * Adds a new tag value to the taxonomy file.
 * Note: This updates the taxonomy file directly.
 *
 * @param category - Category to add to
 * @param tag - Tag value to add
 * @param taxonomyPath - Optional custom path to taxonomy file
 */
export async function addToTaxonomy(
  category: string,
  tag: string,
  taxonomyPath?: string
): Promise<void> {
  const taxonomy = await loadTagTaxonomy(taxonomyPath);

  // Check category exists and allows dynamic values
  const categoryConfig = taxonomy.hierarchy[category];
  if (!categoryConfig) {
    throw new Error(`Category "${category}" does not exist in taxonomy`);
  }

  if (!categoryConfig.allowDynamic) {
    throw new Error(`Category "${category}" does not allow dynamic values`);
  }

  // Check if tag already exists
  if (categoryConfig.values.includes(tag)) {
    console.log(`Tag "${tag}" already exists in category "${category}"`);
    return;
  }

  // Add tag
  categoryConfig.values.push(tag);
  categoryConfig.values.sort(); // Keep sorted

  // Save taxonomy
  const filePath = taxonomyPath || getDefaultTaxonomyPath();
  await fs.writeFile(filePath, JSON.stringify(taxonomy, null, 2), 'utf-8');

  console.log(`Added tag "${tag}" to category "${category}"`);
}

/**
 * Loads tag taxonomy from file.
 *
 * @param taxonomyPath - Optional custom path to taxonomy file
 * @returns Tag taxonomy
 */
export async function loadTagTaxonomy(taxonomyPath?: string): Promise<TagTaxonomy> {
  const filePath = taxonomyPath || getDefaultTaxonomyPath();

  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content) as TagTaxonomy;
  } catch (error) {
    throw new Error(
      `Failed to load tag taxonomy from ${filePath}: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets all existing tags from taxonomy.
 *
 * @param taxonomyPath - Optional custom path to taxonomy file
 * @returns Array of all tag values across all categories
 */
export async function getAllTags(taxonomyPath?: string): Promise<string[]> {
  const taxonomy = await loadTagTaxonomy(taxonomyPath);
  const allTags: string[] = [];

  for (const category of Object.values(taxonomy.hierarchy)) {
    allTags.push(...category.values);
  }

  return [...new Set(allTags)]; // Remove duplicates
}

/**
 * Normalizes tag proposals (lowercase, trim, ensure arrays).
 *
 * @param proposals - Raw proposals to normalize
 * @returns Normalized proposals
 */
export function normalizeProposals(proposals: TagProposal[]): TagProposal[] {
  return proposals.map(proposal => ({
    ...proposal,
    value: proposal.value.toLowerCase().trim(),
    similarExisting: proposal.similarExisting || [],
  }));
}

// Helper functions

function getDefaultTaxonomyPath(): string {
  return path.join(
    process.cwd(),
    '..',
    'scaleapi',
    '.claude',
    'lessons',
    'tag-taxonomy.json'
  );
}

/**
 * Deduplicates tag proposals based on similarity.
 *
 * @param proposals - Tag proposals to deduplicate
 * @param threshold - Similarity threshold (0-1)
 * @returns Deduplicated proposals
 */
function deduplicateProposals(
  proposals: TagProposal[],
  threshold: number
): TagProposal[] {
  const deduplicated: TagProposal[] = [];
  const seen = new Set<string>();

  for (const proposal of proposals) {
    const key = `${proposal.category}:${proposal.value.toLowerCase()}`;

    // Check if already seen
    if (seen.has(key)) {
      continue;
    }

    // Check similarity with existing tags in same category
    const similarExists = deduplicated.some(existing => {
      if (existing.category !== proposal.category) return false;

      const similarity = calculateStringSimilarity(
        existing.value.toLowerCase(),
        proposal.value.toLowerCase()
      );

      return similarity >= threshold;
    });

    if (!similarExists) {
      deduplicated.push(proposal);
      seen.add(key);
    }
  }

  return deduplicated;
}

/**
 * Calculates string similarity using Levenshtein distance.
 *
 * @param str1 - First string
 * @param str2 - Second string
 * @returns Similarity score (0-1)
 */
function calculateStringSimilarity(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;

  if (len1 === 0) return len2 === 0 ? 1 : 0;
  if (len2 === 0) return 0;

  const matrix: number[][] = Array(len1 + 1)
    .fill(null)
    .map(() => Array(len2 + 1).fill(0));

  for (let i = 0; i <= len1; i++) matrix[i][0] = i;
  for (let j = 0; j <= len2; j++) matrix[0][j] = j;

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  const distance = matrix[len1][len2];
  const maxLen = Math.max(len1, len2);

  return 1 - distance / maxLen;
}
