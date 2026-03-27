import fs from 'fs/promises';
import path from 'path';

export interface TaxonomyData {
  version: string;
  hierarchy: Record<string, {
    values: string[];
    required: boolean;
    allowDynamic?: boolean;
    description?: string;
  }>;
  valueHierarchy: Record<string, string[]>; // parent → [children]
  relationships?: Record<string, any>;
}

export async function loadTaxonomy(baseDir: string): Promise<TaxonomyData | null> {
  try {
    const taxonomyPath = path.join(baseDir, 'lessons', 'tag-taxonomy.json');
    const content = await fs.readFile(taxonomyPath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Get all descendants of a tag (children, grandchildren, etc.)
 */
export function getDescendants(tag: string, valueHierarchy: Record<string, string[]>): string[] {
  const descendants: string[] = [];
  const queue = [tag];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = valueHierarchy[current] || [];
    for (const child of children) {
      if (!descendants.includes(child)) {
        descendants.push(child);
        queue.push(child);
      }
    }
  }
  return descendants;
}

/**
 * Get the immediate parent of a tag (or undefined if no parent).
 */
export function getParent(tag: string, valueHierarchy: Record<string, string[]>): string | undefined {
  for (const [parent, children] of Object.entries(valueHierarchy)) {
    if (children.includes(tag)) return parent;
  }
  return undefined;
}

/**
 * Get all ancestors of a tag (parent, grandparent, etc.)
 */
export function getAncestors(tag: string, valueHierarchy: Record<string, string[]>): string[] {
  const ancestors: string[] = [];
  let current = tag;
  while (true) {
    const parent = getParent(current, valueHierarchy);
    if (!parent || ancestors.includes(parent)) break;
    ancestors.push(parent);
    current = parent;
  }
  return ancestors;
}

/**
 * Compute obsidian_tags from a lesson's structured tags.
 * Tags with a parent in valueHierarchy become "parent/child" (Obsidian nested tag format).
 * Tags without a parent are kept as-is.
 */
export function computeObsidianTags(
  tags: Record<string, string | string[]>,
  valueHierarchy: Record<string, string[]>
): string[] {
  const obsidianTags = new Set<string>();
  for (const tagValue of Object.values(tags).flat()) {
    if (typeof tagValue !== 'string') continue;
    const parent = getParent(tagValue, valueHierarchy);
    if (parent) {
      obsidianTags.add(`${parent}/${tagValue}`);
    } else {
      obsidianTags.add(tagValue);
    }
  }
  return Array.from(obsidianTags).sort();
}
