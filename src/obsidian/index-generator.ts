import fs from 'fs/promises';
import path from 'path';
import Database from 'better-sqlite3';
import { getDatabase } from '../db/index.js';

interface EntryMeta {
  id: string;
  type: string;
  title: string;
  source_path: string;
  visibility: string;
  relevance: string;
  updated_at: string;
  tokens: number;
}

/**
 * Generate the root INDEX.md — Map of Content for the Obsidian vault.
 */
export async function generateIndexMd(baseDir: string): Promise<void> {
  const db = getDatabase(baseDir);

  const entries = db.prepare(`
    SELECT id, type, title, source_path, visibility, relevance, updated_at, tokens
    FROM entries
    ORDER BY updated_at DESC
  `).all() as EntryMeta[];

  // Group by category (derived from directory path)
  const categories = new Map<string, EntryMeta[]>();
  const observations: EntryMeta[] = [];

  for (const entry of entries) {
    if (entry.type === 'observation' || entry.source_path.includes('/observations/')) {
      observations.push(entry);
      continue;
    }

    // Extract category from path: lessons/frontend/foo.md -> frontend
    const relative = entry.source_path.replace(baseDir + '/', '');
    const parts = relative.split('/');
    const category = parts.length >= 3 ? parts[1] : 'general';

    if (!categories.has(category)) categories.set(category, []);
    categories.get(category)!.push(entry);
  }

  // Build INDEX.md content
  let content = `# Knowledge Base\n\n`;
  content += `> Auto-generated index. ${entries.length} entries across ${categories.size} categories.\n`;
  content += `> Last updated: ${new Date().toISOString().slice(0, 10)}\n\n`;

  // Recent entries
  const recent = entries.slice(0, 10);
  content += `## Recently Updated\n\n`;
  for (const entry of recent) {
    const icon = entry.type === 'observation' ? '📝' : entry.relevance === 'high' ? '⭐' : '📄';
    content += `- ${icon} [[${entry.id}|${entry.title}]] — _${entry.updated_at.slice(0, 10)}_\n`;
  }
  content += '\n';

  // Categories
  content += `## By Category\n\n`;
  const sortedCategories = [...categories.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  for (const [category, catEntries] of sortedCategories) {
    content += `### ${category.charAt(0).toUpperCase() + category.slice(1)} (${catEntries.length})\n\n`;
    const sorted = catEntries.sort((a, b) => a.title.localeCompare(b.title));
    for (const entry of sorted) {
      const icon = entry.relevance === 'high' ? '⭐' : '📄';
      content += `- ${icon} [[${entry.id}|${entry.title}]]\n`;
    }
    content += '\n';
  }

  // Observations section
  if (observations.length > 0) {
    content += `## Session Observations (${observations.length})\n\n`;
    content += `Auto-captured insights from coding sessions.\n\n`;

    // Group by month
    const months = new Map<string, EntryMeta[]>();
    for (const obs of observations) {
      const month = obs.updated_at.slice(0, 7);
      if (!months.has(month)) months.set(month, []);
      months.get(month)!.push(obs);
    }

    const sortedMonths = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    for (const [month, monthObs] of sortedMonths) {
      content += `### ${month}\n\n`;
      for (const obs of monthObs) {
        content += `- 📝 [[${obs.id}|${obs.title}]]\n`;
      }
      content += '\n';
    }
  }

  await fs.writeFile(path.join(baseDir, 'INDEX.md'), content, 'utf-8');
  console.error(`Generated INDEX.md (${entries.length} entries)`);
}

/**
 * Generate observations/_index.md — monthly index for observations.
 */
export async function generateObservationsIndex(baseDir: string): Promise<void> {
  const observationsDir = path.join(baseDir, 'observations');

  try {
    await fs.access(observationsDir);
  } catch {
    return; // No observations directory
  }

  const db = getDatabase(baseDir);
  const observations = db.prepare(`
    SELECT id, title, updated_at, relevance
    FROM entries
    WHERE type = 'observation'
    ORDER BY updated_at DESC
  `).all() as EntryMeta[];

  if (observations.length === 0) return;

  let content = `# Session Observations\n\n`;
  content += `> Auto-captured insights from coding sessions.\n`;
  content += `> ${observations.length} observations total.\n\n`;

  // Group by month
  const months = new Map<string, EntryMeta[]>();
  for (const obs of observations) {
    const month = obs.updated_at.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month)!.push(obs);
  }

  const sortedMonths = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  for (const [month, monthObs] of sortedMonths) {
    content += `## ${month} (${monthObs.length})\n\n`;
    for (const obs of monthObs) {
      content += `- [[${obs.id}|${obs.title}]] — _${obs.updated_at.slice(0, 10)}_\n`;
    }
    content += '\n';
  }

  await fs.writeFile(path.join(observationsDir, '_index.md'), content, 'utf-8');
  console.error(`Generated observations/_index.md (${observations.length} observations)`);
}
