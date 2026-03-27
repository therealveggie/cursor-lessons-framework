import Database from 'better-sqlite3';

export const SCHEMA_VERSION = 1;

export function initializeSchema(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'lesson',
      title TEXT NOT NULL,
      source_path TEXT NOT NULL,
      visibility TEXT DEFAULT 'private',
      relevance TEXT DEFAULT 'medium',
      content TEXT,
      content_hash TEXT,
      tokens INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entry_tags (
      entry_id TEXT REFERENCES entries(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (entry_id, category, value)
    );

    CREATE INDEX IF NOT EXISTS idx_tags_value ON entry_tags(value);
    CREATE INDEX IF NOT EXISTS idx_tags_category ON entry_tags(category, value);
    CREATE INDEX IF NOT EXISTS idx_entries_type ON entries(type);
    CREATE INDEX IF NOT EXISTS idx_entries_visibility ON entries(visibility);

    CREATE TABLE IF NOT EXISTS embeddings (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      embedding BLOB NOT NULL,
      model TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      project TEXT,
      cwd TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      observation_ids TEXT
    );
  `);

  // FTS5 virtual table (cannot use IF NOT EXISTS, so check first)
  const ftsExists = db.prepare(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='entries_fts'`
  ).get();

  if (!ftsExists) {
    db.exec(`
      CREATE VIRTUAL TABLE entries_fts USING fts5(
        id, title, content, tokenize='porter'
      );
    `);
  }

  // Set schema version if not already set
  const versionRow = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  if (!versionRow) {
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION);
  }
}
