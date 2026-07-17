import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { Database } from 'bun:sqlite'

const dataDir = resolve(import.meta.dir, '../data')
mkdirSync(dataDir, { recursive: true })

export const db = new Database(resolve(dataDir, 'loop-room.db'), { create: true })

db.run('PRAGMA journal_mode = WAL')
db.run('PRAGMA foreign_keys = ON')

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

db.run(`
  CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id),
    name TEXT NOT NULL,
    description TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`)
db.run('CREATE INDEX IF NOT EXISTS idx_boards_project ON boards(project_id)')

db.run(`
  CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id),
    title TEXT NOT NULL,
    goal TEXT,
    category TEXT,
    status TEXT NOT NULL DEFAULT 'backlog',
    position INTEGER NOT NULL DEFAULT 0,
    done_condition TEXT NOT NULL DEFAULT '[]',
    max_iterations INTEGER NOT NULL DEFAULT 8,
    max_tokens INTEGER NOT NULL DEFAULT 500000,
    max_minutes INTEGER NOT NULL DEFAULT 45,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`)
db.run('CREATE INDEX IF NOT EXISTS idx_cards_board ON cards(board_id)')
