import Database from 'better-sqlite3';
import path from 'path';
import { initializeSchema } from './schema.js';

let dbInstance: Database.Database | null = null;

export function getDatabase(baseDir: string): Database.Database {
  if (dbInstance) return dbInstance;

  const dbPath = path.join(baseDir, 'knowledge.db');
  dbInstance = new Database(dbPath);
  initializeSchema(dbInstance);
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function resetDatabase(db: Database.Database): void {
  db.exec(`
    DELETE FROM embeddings;
    DELETE FROM entry_tags;
    DELETE FROM entries_fts;
    DELETE FROM entries;
  `);
}
