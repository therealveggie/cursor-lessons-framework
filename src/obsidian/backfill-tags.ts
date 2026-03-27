#!/usr/bin/env node
/**
 * Backfill existing lesson files with inline #tags at the bottom
 * for Obsidian tag pane compatibility.
 *
 * Usage: node backfill-tags.js <baseDir>
 */

import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { loadTaxonomy, computeObsidianTags } from '../utils/taxonomy.js';

const TAG_CATEGORIES = ['repo', 'team', 'product', 'flow', 'component', 'technology', 'type'];

async function processFile(
  filePath: string,
  valueHierarchy: Record<string, string[]>
): Promise<boolean> {
  const content = await fs.readFile(filePath, 'utf-8');
  const parsed = matter(content);

  // Extract tags from frontmatter
  let tags: Record<string, string | string[]> = {};
  if (parsed.data.tags && typeof parsed.data.tags === 'object' && !Array.isArray(parsed.data.tags)) {
    tags = parsed.data.tags;
  } else {
    for (const cat of TAG_CATEGORIES) {
      if (parsed.data[cat] !== undefined) tags[cat] = parsed.data[cat];
    }
  }

  if (Object.keys(tags).length === 0) return false;

  // Compute obsidian tags
  const obsidianTags = computeObsidianTags(tags, valueHierarchy);
  if (obsidianTags.length === 0) return false;

  // Check if inline tags already exist at the bottom
  const trimmedContent = parsed.content.trimEnd();
  if (trimmedContent.includes('\n---\n#') || trimmedContent.endsWith('#')) {
    // Already has inline tags section
    return false;
  }

  // Build inline tags line
  const inlineTagsLine = obsidianTags.map(t => `#${t}`).join(' ');

  // Append inline tags to content
  const updatedContent = parsed.content.trimEnd() + '\n\n---\n' + inlineTagsLine + '\n';

  // Ensure obsidian_tags is in frontmatter
  parsed.data.obsidian_tags = obsidianTags;

  // Write back
  const updated = matter.stringify(updatedContent, parsed.data);
  await fs.writeFile(filePath, updated, 'utf-8');
  return true;
}

async function scanDir(
  dir: string,
  valueHierarchy: Record<string, string[]>,
  stats: { updated: number; skipped: number }
): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await scanDir(fullPath, valueHierarchy, stats);
    } else if (entry.name.endsWith('.md') && !['README.md', 'INDEX.md', '_index.md'].includes(entry.name)) {
      const wasUpdated = await processFile(fullPath, valueHierarchy);
      if (wasUpdated) {
        stats.updated++;
        console.error(`  Updated: ${entry.name}`);
      } else {
        stats.skipped++;
      }
    }
  }
}

async function main() {
  const baseDir = process.argv[2] || '/Users/ganashsai.vannithamby/scale-cursor-lessons';

  console.error('Backfilling inline #tags for Obsidian compatibility...');

  const taxonomy = await loadTaxonomy(baseDir);
  const valueHierarchy = taxonomy?.valueHierarchy ?? {};

  const stats = { updated: 0, skipped: 0 };

  await scanDir(path.join(baseDir, 'lessons'), valueHierarchy, stats);
  await scanDir(path.join(baseDir, 'lessons-private'), valueHierarchy, stats);
  await scanDir(path.join(baseDir, 'observations'), valueHierarchy, stats);

  console.error(`Done: ${stats.updated} updated, ${stats.skipped} skipped`);
}

main().catch(error => {
  console.error('Backfill failed:', error);
  process.exit(1);
});
