import Database from 'better-sqlite3';
import { Lesson, SearchOptions } from '../types.js';
import { getDatabase } from '../db/index.js';
import { embed, cosineSimilarity, bufferToEmbedding } from '../embeddings/provider.js';

export interface SearchResult {
  entry: EntryRow;
  score: number;
  scoreBreakdown?: {
    fts: number;
    tag: number;
    recency: number;
    embedding?: number;
  };
}

export interface EntryRow {
  id: string;
  type: string;
  title: string;
  source_path: string;
  visibility: string;
  relevance: string;
  content: string;
  content_hash: string;
  tokens: number;
  created_at: string;
  updated_at: string;
}

export class LessonSearcher {
  private db: Database.Database;

  constructor(baseDir: string) {
    this.db = getDatabase(baseDir);
  }

  search(options: SearchOptions): Lesson[] {
    const results = this.searchWithScores(options);
    return results.map(r => this.rowToLesson(r.entry));
  }

  searchWithScores(options: SearchOptions): SearchResult[] {
    const maxResults = options.maxResults || 10;
    let candidateIds: Set<string> | null = null;

    // Filter by visibility
    if (options.visibility) {
      const rows = this.db.prepare(
        'SELECT id FROM entries WHERE visibility = ?'
      ).all(options.visibility) as { id: string }[];
      candidateIds = new Set(rows.map(r => r.id));
    }

    // Filter by tags (intersection with current candidates)
    if (options.tags && options.tags.length > 0) {
      const placeholders = options.tags.map(() => '?').join(',');
      const rows = this.db.prepare(
        `SELECT DISTINCT entry_id FROM entry_tags WHERE value IN (${placeholders})`
      ).all(...options.tags) as { entry_id: string }[];
      const tagIds = new Set(rows.map(r => r.entry_id));

      if (candidateIds) {
        candidateIds = new Set([...candidateIds].filter(id => tagIds.has(id)));
      } else {
        candidateIds = tagIds;
      }
    }

    // Filter by relevance
    if (options.relevance) {
      const rows = this.db.prepare(
        'SELECT id FROM entries WHERE relevance = ?'
      ).all(options.relevance) as { id: string }[];
      const relIds = new Set(rows.map(r => r.id));

      if (candidateIds) {
        candidateIds = new Set([...candidateIds].filter(id => relIds.has(id)));
      } else {
        candidateIds = relIds;
      }
    }

    // Score candidates
    let scored: SearchResult[] = [];

    if (options.query) {
      // FTS5 search (synchronous)
      scored = this.ftsSearch(options.query, candidateIds);
    } else {
      // No query — return all candidates sorted by recency
      const entries = candidateIds
        ? this.getEntriesByIds([...candidateIds])
        : this.getAllEntries();

      scored = entries.map(entry => ({
        entry,
        score: this.recencyScore(entry.updated_at),
      }));
    }

    // Sort: private first (higher priority), then by score
    scored.sort((a, b) => {
      if (a.entry.visibility === 'private' && b.entry.visibility !== 'private') return -1;
      if (a.entry.visibility !== 'private' && b.entry.visibility === 'private') return 1;
      return b.score - a.score;
    });

    return scored.slice(0, maxResults);
  }

  private ftsSearch(query: string, candidateIds: Set<string> | null): SearchResult[] {
    // Sanitize query for FTS5 — escape special characters and make terms prefix-matchable
    const sanitized = query
      .replace(/['"(){}[\]*:^~!@#$%&]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(term => `"${term}"`)
      .join(' OR ');

    if (!sanitized) return [];

    try {
      const rows = this.db.prepare(`
        SELECT e.*, rank
        FROM entries_fts fts
        JOIN entries e ON e.id = fts.id
        WHERE entries_fts MATCH ?
        ORDER BY rank
        LIMIT 50
      `).all(sanitized) as (EntryRow & { rank: number })[];

      let results = rows;
      if (candidateIds) {
        results = results.filter(r => candidateIds.has(r.id));
      }

      // Normalize FTS rank (rank is negative, lower is better)
      const maxRank = Math.min(...results.map(r => r.rank), -0.001);
      return results.map(r => ({
        entry: r,
        score: (r.rank / maxRank) * 0.7 + this.recencyScore(r.updated_at) * 0.3,
        scoreBreakdown: {
          fts: r.rank / maxRank,
          tag: 0,
          recency: this.recencyScore(r.updated_at),
        },
      }));
    } catch (error) {
      console.error('FTS search error:', error);
      // Fallback to LIKE search
      return this.likeSearch(query, candidateIds);
    }
  }

  private likeSearch(query: string, candidateIds: Set<string> | null): SearchResult[] {
    const pattern = `%${query}%`;
    let rows = this.db.prepare(`
      SELECT * FROM entries
      WHERE title LIKE ? OR content LIKE ? OR id LIKE ?
      LIMIT 50
    `).all(pattern, pattern, pattern) as EntryRow[];

    if (candidateIds) {
      rows = rows.filter(r => candidateIds.has(r.id));
    }

    return rows.map(r => ({
      entry: r,
      score: this.recencyScore(r.updated_at),
    }));
  }

  private recencyScore(updatedAt: string): number {
    const daysSince = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60 * 60 * 24);
    return Math.exp(-daysSince / 180); // Half-life of ~6 months
  }

  private getEntriesByIds(ids: string[]): EntryRow[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.db.prepare(
      `SELECT * FROM entries WHERE id IN (${placeholders}) ORDER BY updated_at DESC`
    ).all(...ids) as EntryRow[];
  }

  private getAllEntries(): EntryRow[] {
    return this.db.prepare(
      'SELECT * FROM entries ORDER BY updated_at DESC'
    ).all() as EntryRow[];
  }

  /**
   * Semantic search combining FTS + embedding similarity + tag overlap + recency.
   * This is the async version that provides the best results.
   */
  async searchSemantic(options: SearchOptions): Promise<SearchResult[]> {
    const maxResults = options.maxResults || 10;

    if (!options.query) {
      // No query — fall back to synchronous search
      return this.searchWithScores(options);
    }

    // Get FTS results
    const ftsResults = this.searchWithScores(options);
    const ftsMap = new Map(ftsResults.map(r => [r.entry.id, r]));

    // Get embedding results
    let embeddingMap = new Map<string, number>();
    try {
      const queryEmbedding = await embed(options.query);
      embeddingMap = this.embeddingSimilaritySearch(queryEmbedding, options);
    } catch (error) {
      console.error('Embedding search failed, using FTS only:', error);
    }

    // Merge candidate sets
    const allIds = new Set([...ftsMap.keys(), ...embeddingMap.keys()]);
    const merged: SearchResult[] = [];

    for (const id of allIds) {
      const ftsResult = ftsMap.get(id);
      const embeddingScore = embeddingMap.get(id) || 0;

      const entry = ftsResult?.entry || this.getEntryRow(id);
      if (!entry) continue;

      // Apply visibility/tag filters
      if (options.visibility && entry.visibility !== options.visibility) continue;

      const ftsScore = ftsResult?.scoreBreakdown?.fts || 0;
      const recencyScore = this.recencyScore(entry.updated_at);

      // Multi-signal fusion
      const finalScore =
        0.4 * embeddingScore +
        0.3 * ftsScore +
        0.2 * 0 + // tag overlap (applied via filters already)
        0.1 * recencyScore;

      merged.push({
        entry,
        score: finalScore,
        scoreBreakdown: {
          fts: ftsScore,
          tag: 0,
          recency: recencyScore,
          embedding: embeddingScore,
        },
      });
    }

    // Sort by score, private first
    merged.sort((a, b) => {
      if (a.entry.visibility === 'private' && b.entry.visibility !== 'private') return -1;
      if (a.entry.visibility !== 'private' && b.entry.visibility === 'private') return 1;
      return b.score - a.score;
    });

    return merged.slice(0, maxResults);
  }

  /**
   * Find entries similar to a given embedding.
   */
  private embeddingSimilaritySearch(
    queryEmbedding: Float32Array,
    options: SearchOptions
  ): Map<string, number> {
    const rows = this.db.prepare(`
      SELECT e.id, e.visibility, emb.embedding
      FROM embeddings emb
      JOIN entries e ON e.id = emb.entry_id
    `).all() as { id: string; visibility: string; embedding: Buffer }[];

    const similarities = new Map<string, number>();

    for (const row of rows) {
      if (options.visibility && row.visibility !== options.visibility) continue;

      const entryEmbedding = bufferToEmbedding(row.embedding);
      const similarity = cosineSimilarity(queryEmbedding, entryEmbedding);

      if (similarity > 0.2) { // Threshold to reduce noise
        similarities.set(row.id, similarity);
      }
    }

    return similarities;
  }

  /**
   * Find the top-N most similar entries to a given entry by embedding.
   */
  async findSimilar(entryId: string, maxResults: number = 5): Promise<SearchResult[]> {
    const embRow = this.db.prepare(
      'SELECT embedding FROM embeddings WHERE entry_id = ?'
    ).get(entryId) as { embedding: Buffer } | undefined;

    if (!embRow) return [];

    const queryEmbedding = bufferToEmbedding(embRow.embedding);
    const similarities = this.embeddingSimilaritySearch(queryEmbedding, {});

    // Remove self
    similarities.delete(entryId);

    // Sort and return top N
    const sorted = [...similarities.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxResults);

    return sorted.map(([id, score]) => {
      const entry = this.getEntryRow(id)!;
      return { entry, score, scoreBreakdown: { fts: 0, tag: 0, recency: 0, embedding: score } };
    }).filter(r => r.entry);
  }

  private getEntryRow(id: string): EntryRow | undefined {
    return this.db.prepare('SELECT * FROM entries WHERE id = ?').get(id) as EntryRow | undefined;
  }

  // Compatibility methods for existing code

  getById(id: string): Lesson | undefined {
    const row = this.db.prepare('SELECT * FROM entries WHERE id = ?').get(id) as EntryRow | undefined;
    if (!row) return undefined;
    return this.rowToLesson(row);
  }

  getByTag(tag: string): Lesson[] {
    const rows = this.db.prepare(`
      SELECT e.* FROM entries e
      JOIN entry_tags t ON t.entry_id = e.id
      WHERE t.value = ?
    `).all(tag) as EntryRow[];
    return rows.map(r => this.rowToLesson(r));
  }

  getAllTags(): string[] {
    const rows = this.db.prepare(
      'SELECT DISTINCT value FROM entry_tags ORDER BY value'
    ).all() as { value: string }[];
    return rows.map(r => r.value);
  }

  getTagCounts(): Record<string, number> {
    const rows = this.db.prepare(`
      SELECT value, COUNT(DISTINCT entry_id) as count
      FROM entry_tags
      GROUP BY value
      ORDER BY count DESC
    `).all() as { value: string; count: number }[];

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.value] = row.count;
    }
    return counts;
  }

  searchAll(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: undefined });
  }

  searchShared(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: 'shared' });
  }

  searchPrivate(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: 'private' });
  }

  private rowToLesson(row: EntryRow): Lesson {
    // Reconstruct tags from entry_tags table
    const tagRows = this.db.prepare(
      'SELECT category, value FROM entry_tags WHERE entry_id = ?'
    ).all(row.id) as { category: string; value: string }[];

    const tags: Record<string, string | string[]> = {};
    for (const tagRow of tagRows) {
      if (tags[tagRow.category]) {
        const existing = tags[tagRow.category];
        if (Array.isArray(existing)) {
          existing.push(tagRow.value);
        } else {
          tags[tagRow.category] = [existing, tagRow.value];
        }
      } else {
        tags[tagRow.category] = tagRow.value;
      }
    }

    return {
      id: row.id,
      title: row.title,
      visibility: row.visibility as 'shared' | 'private',
      sourcePath: row.source_path,
      tags,
      content: row.content || '',
      created: row.created_at,
      updated: row.updated_at,
      relevance: (row.relevance as 'high' | 'medium' | 'low') || 'medium',
      tokens: row.tokens || 0,
    };
  }
}
