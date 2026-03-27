#!/usr/bin/env node
/**
 * Process the JSON output from claude -p distillation.
 * Writes observation markdown files and updates the index.
 *
 * Usage: node process-distillation.js <baseDir> <monthDir> < distillation.json
 */

import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { IndexBuilder } from '../indexer/builder.js';
import { LessonSearcher } from '../indexer/searcher.js';
import { checkDedup } from '../tools/create.js';
import { closeDatabase } from '../db/index.js';
import { loadTaxonomy, computeObsidianTags } from '../utils/taxonomy.js';
import { sanitizeDirectoryName } from '../utils/category.js';

interface DistilledLesson {
  id: string;
  title: string;
  content: string;
  tags: Record<string, string | string[]>;
  relevance: 'high' | 'medium' | 'low';
}

async function main() {
  const baseDir = process.argv[2];
  const monthDir = process.argv[3];

  if (!baseDir || !monthDir) {
    console.error('Usage: process-distillation.js <baseDir> <monthDir>');
    process.exit(1);
  }

  // Read JSON from stdin
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  let distillation: { lessons: DistilledLesson[] };
  try {
    // Try to extract JSON from the response (claude -p may include extra text)
    const jsonMatch = input.match(/\{[\s\S]*"lessons"[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('No valid JSON found in distillation output');
      process.exit(0);
    }
    distillation = JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error('Failed to parse distillation JSON:', error);
    process.exit(0);
  }

  if (!distillation.lessons || distillation.lessons.length === 0) {
    console.error('No lessons to capture from this session.');
    process.exit(0);
  }

  // Ensure month directory exists
  await fs.mkdir(monthDir, { recursive: true });

  const taxonomy = await loadTaxonomy(baseDir);
  const valueHierarchy = taxonomy?.valueHierarchy ?? {};

  let created = 0;
  let skipped = 0;

  for (const lesson of distillation.lessons) {
    // Dedup check
    const dedup = await checkDedup(lesson.content, lesson.title, baseDir);

    if (dedup.isDuplicate) {
      console.error(`Skipping duplicate: "${lesson.title}" (${(dedup.similarEntries[0]?.similarity * 100).toFixed(0)}% similar to "${dedup.similarEntries[0]?.title}")`);
      skipped++;
      continue;
    }

    // Generate date-prefixed ID
    const datePrefix = new Date().toISOString().slice(0, 10);
    const id = lesson.id.startsWith(datePrefix)
      ? lesson.id
      : `${datePrefix}-${lesson.id}`;

    // Compute related links from dedup results
    const relatedIds = dedup.similarEntries
      .filter(s => s.similarity > 0.5)
      .map(s => s.id);

    // Compute obsidian_tags
    const obsidian_tags = computeObsidianTags(lesson.tags, valueHierarchy);

    // Build frontmatter
    const frontmatter: Record<string, any> = {
      id,
      title: lesson.title,
      type: 'observation',
      tags: lesson.tags,
      obsidian_tags,
      visibility: 'private',
      relevance: lesson.relevance || 'medium',
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
      tokens: Math.ceil(lesson.content.length / 4),
    };

    if (relatedIds.length > 0) {
      frontmatter.related = relatedIds.map(rid => `[[${rid}]]`);
    }

    // Write markdown file
    const filename = `${sanitizeDirectoryName(id)}.md`;
    const filePath = path.join(monthDir, filename);
    const fileContent = matter.stringify(lesson.content, frontmatter);
    await fs.writeFile(filePath, fileContent, 'utf-8');

    console.error(`Created observation: ${filename}`);
    if (relatedIds.length > 0) {
      console.error(`  Linked to: ${relatedIds.join(', ')}`);
    }
    created++;
  }

  // Rebuild index if we created any observations
  if (created > 0) {
    console.error(`Rebuilding index (${created} new observations)...`);
    const builder = new IndexBuilder(baseDir);
    await builder.buildIndex();
  }

  console.error(`Distillation complete: ${created} created, ${skipped} skipped`);
  closeDatabase();
}

main().catch(error => {
  console.error('Distillation processing failed:', error);
  process.exit(1);
});
