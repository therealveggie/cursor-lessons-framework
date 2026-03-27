import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import matter from 'gray-matter';
import Database from 'better-sqlite3';
import { Lesson } from '../types.js';
import { loadTaxonomy, getAncestors, TaxonomyData } from '../utils/taxonomy.js';
import { getDatabase, resetDatabase } from '../db/index.js';
import { embed, embeddingToBuffer, EMBEDDING_MODEL } from '../embeddings/provider.js';

const TAG_CATEGORIES = ['repo', 'team', 'product', 'flow', 'component', 'technology', 'type'];

export interface IndexStats {
  totalEntries: number;
  totalTokens: number;
  lessonCount: number;
  observationCount: number;
}

export class IndexBuilder {
  private baseDir: string;
  private lessonDirs: Array<{
    path: string;
    visibility: 'shared' | 'private';
  }>;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    this.lessonDirs = [
      { path: path.join(baseDir, 'lessons'), visibility: 'shared' },
      { path: path.join(baseDir, 'lessons-private'), visibility: 'private' },
      { path: path.join(baseDir, 'observations'), visibility: 'private' },
    ];
  }

  async buildIndex(): Promise<IndexStats> {
    const db = getDatabase(this.baseDir);
    const taxonomy = await loadTaxonomy(this.baseDir);
    const valueHierarchy = taxonomy?.valueHierarchy ?? {};

    // Clear existing data and rebuild
    resetDatabase(db);

    const lessons: Lesson[] = [];

    // Scan all directories
    for (const dir of this.lessonDirs) {
      try {
        await fs.access(dir.path);
      } catch {
        continue;
      }

      const isObservations = dir.path.endsWith('observations');
      await this.scanDirectory(
        dir.path,
        '',
        dir.visibility,
        isObservations ? 'observation' : 'lesson',
        lessons
      );
    }

    // Batch insert into SQLite
    const insertEntry = db.prepare(`
      INSERT OR REPLACE INTO entries (id, type, title, source_path, visibility, relevance, content, content_hash, tokens, created_at, updated_at)
      VALUES (@id, @type, @title, @sourcePath, @visibility, @relevance, @content, @contentHash, @tokens, @createdAt, @updatedAt)
    `);

    const insertTag = db.prepare(`
      INSERT OR IGNORE INTO entry_tags (entry_id, category, value)
      VALUES (@entryId, @category, @value)
    `);

    const insertFts = db.prepare(`
      INSERT INTO entries_fts (id, title, content)
      VALUES (@id, @title, @content)
    `);

    const insertAll = db.transaction((entries: Lesson[]) => {
      for (const entry of entries) {
        const content = entry.content || '';
        const contentHash = crypto.createHash('sha256').update(content).digest('hex');
        const now = new Date().toISOString();

        const params = {
          id: String(entry.id),
          type: String((entry as any).entryType || 'lesson'),
          title: String(entry.title || 'Untitled'),
          sourcePath: String(entry.sourcePath),
          visibility: String(entry.visibility || 'private'),
          relevance: String(entry.relevance || 'medium'),
          content: String(content),
          contentHash: String(contentHash),
          tokens: Number(entry.tokens) || 0,
          createdAt: String(entry.created || now),
          updatedAt: String(entry.updated || now),
        };

        insertEntry.run(params);

        insertFts.run({
          id: params.id,
          title: params.title,
          content: params.content,
        });

        // Insert tags (with ancestor expansion)
        const tags = entry.tags;
        for (const [category, values] of Object.entries(tags)) {
          const tagValues = Array.isArray(values) ? values : [values];
          for (const value of tagValues) {
            if (typeof value !== 'string') continue;

            insertTag.run({ entryId: params.id, category, value });

            const ancestors = getAncestors(value, valueHierarchy);
            for (const ancestor of ancestors) {
              insertTag.run({ entryId: params.id, category, value: ancestor });
            }
          }
        }
      }
    });

    insertAll(lessons);

    // Compute embeddings (async, separate pass)
    await this.computeEmbeddings(db, lessons);

    const stats = this.getStats(db);
    console.error(`Index built: ${stats.totalEntries} entries, ${stats.totalTokens} tokens`);
    return stats;
  }

  private async computeEmbeddings(db: Database.Database, lessons: Lesson[]): Promise<void> {
    const insertEmbedding = db.prepare(`
      INSERT OR REPLACE INTO embeddings (entry_id, embedding, model, updated_at)
      VALUES (?, ?, ?, ?)
    `);

    const existingHashes = new Map<string, string>();
    const existingRows = db.prepare(
      'SELECT entry_id, updated_at FROM embeddings'
    ).all() as { entry_id: string; updated_at: string }[];
    for (const row of existingRows) {
      existingHashes.set(row.entry_id, row.updated_at);
    }

    let computed = 0;
    let skipped = 0;

    for (const entry of lessons) {
      // Skip if embedding already exists and content hasn't changed
      const entryRow = db.prepare(
        'SELECT content_hash FROM entries WHERE id = ?'
      ).get(entry.id) as { content_hash: string } | undefined;

      if (existingHashes.has(entry.id) && entryRow) {
        skipped++;
        continue;
      }

      try {
        const textToEmbed = `${entry.title}\n\n${entry.content || ''}`.slice(0, 4000);
        const embedding = await embed(textToEmbed);
        const buffer = embeddingToBuffer(embedding);

        insertEmbedding.run(
          entry.id,
          buffer,
          EMBEDDING_MODEL,
          new Date().toISOString()
        );
        computed++;

        if (computed % 10 === 0) {
          console.error(`  Embedded ${computed}/${lessons.length - skipped} entries...`);
        }
      } catch (error) {
        console.error(`  Failed to embed ${entry.id}:`, error);
      }
    }

    console.error(`Embeddings: ${computed} computed, ${skipped} cached`);
  }

  private async scanDirectory(
    dir: string,
    relativePath: string,
    visibility: 'shared' | 'private',
    entryType: 'lesson' | 'observation',
    lessons: Lesson[]
  ): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(relativePath, entry.name);

      if (entry.isDirectory()) {
        await this.scanDirectory(fullPath, relPath, visibility, entryType, lessons);
      } else if (entry.name.endsWith('.md') && entry.name !== 'README.md' && entry.name !== 'INDEX.md' && entry.name !== '_index.md') {
        const lesson = await this.parseLesson(fullPath, relPath, visibility, entryType);
        if (lesson) lessons.push(lesson);
      }
    }
  }

  private async parseLesson(
    filePath: string,
    relativePath: string,
    visibility: 'shared' | 'private',
    entryType: 'lesson' | 'observation'
  ): Promise<(Lesson & { entryType: string }) | null> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const { data, content: markdown } = matter(content);

      const estimatedTokens = Math.ceil(markdown.length / 4);

      let tags: Record<string, string | string[]> = {};
      if (data.tags && typeof data.tags === 'object' && !Array.isArray(data.tags)) {
        tags = data.tags;
      } else {
        for (const cat of TAG_CATEGORIES) {
          if (data[cat] !== undefined) tags[cat] = data[cat];
        }
      }

      // entryType is 'lesson' or 'observation' based on directory
      // data.type is a content classification tag (architecture, guide, etc.) — not the entry type

      return {
        id: data.id || path.basename(filePath, '.md'),
        title: data.title || 'Untitled',
        visibility,
        sourcePath: filePath,
        tags,
        content: markdown,
        created: data.created || new Date().toISOString(),
        updated: data.updated || new Date().toISOString(),
        relevance: data.relevance || 'medium',
        tokens: data.tokens || estimatedTokens,
        summary: data.summary,
        changelog: data.changelog || [],
        mergedFrom: data.mergedFrom,
        splitFrom: data.splitFrom,
        entryType: entryType,
      } as Lesson & { entryType: string };
    } catch (error) {
      console.error(`Error parsing ${filePath}:`, error);
      return null;
    }
  }

  private getStats(db: Database.Database): IndexStats {
    const totalEntries = (db.prepare('SELECT COUNT(*) as count FROM entries').get() as any).count;
    const totalTokens = (db.prepare('SELECT COALESCE(SUM(tokens), 0) as total FROM entries').get() as any).total;
    const lessonCount = (db.prepare("SELECT COUNT(*) as count FROM entries WHERE type = 'lesson'").get() as any).count;
    const observationCount = (db.prepare("SELECT COUNT(*) as count FROM entries WHERE type = 'observation'").get() as any).count;

    return { totalEntries, totalTokens, lessonCount, observationCount };
  }
}
