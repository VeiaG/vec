// SQLite (node:sqlite, no native modules). Better Auth creates and migrates its own
// tables (user, session, account, verification); this file owns the app's tables.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDb(dataDir: string | ':memory:'): DatabaseSync {
  let file = ':memory:'
  if (dataDir !== ':memory:') {
    mkdirSync(dataDir, { recursive: true })
    file = join(dataDir, 'vec.db')
  }
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  return db
}

/** App tables. Run after Better Auth's migrations (graphs reference "user"). */
export function migrateApp(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS graphs (
      id         TEXT PRIMARY KEY,
      owner      TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      data       TEXT NOT NULL,
      lines      INTEGER NOT NULL,
      bytes      INTEGER NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS graphs_owner ON graphs(owner, updated_at DESC);
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)
}
