import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { Database } from 'bun:sqlite'

const dataDir = resolve(import.meta.dir, '../data')
mkdirSync(dataDir, { recursive: true })

export const db = new Database(resolve(dataDir, 'loop-room.db'), { create: true })

db.run('PRAGMA journal_mode = WAL')

db.run(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT NOT NULL,
    description TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`)

// Migration: projects gained archived_at after the first schema shipped.
const projectColumns = db.query('PRAGMA table_info(projects)').all() as {
  name: string
}[]
if (!projectColumns.some((col) => col.name === 'archived_at')) {
  db.run('ALTER TABLE projects ADD COLUMN archived_at TEXT')
}
