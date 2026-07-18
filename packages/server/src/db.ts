import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { Database } from 'bun:sqlite'

// Overridable for tests and fresh-database checks.
const dataDir = process.env.LOOP_ROOM_DATA_DIR ?? resolve(import.meta.dir, '../data')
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

// Migration: boards gained auto_dispatch with the dispatcher (P2).
// Must run AFTER the CREATE above — on fresh databases the table does not
// exist yet, so an earlier check would skip the ALTER forever (LR-C1).
const boardColumns = db.query('PRAGMA table_info(boards)').all() as { name: string }[]
if (!boardColumns.some((col) => col.name === 'auto_dispatch')) {
  db.run('ALTER TABLE boards ADD COLUMN auto_dispatch INTEGER NOT NULL DEFAULT 0')
}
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

db.run(`
  CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL REFERENCES cards(id),
    board_id TEXT NOT NULL,
    pid INTEGER,
    status TEXT NOT NULL DEFAULT 'active',
    reason TEXT,
    iterations INTEGER NOT NULL DEFAULT 0,
    tokens INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    ended_at TEXT
  )
`)
db.run('CREATE INDEX IF NOT EXISTS idx_runs_card ON runs(card_id)')

db.run(`
  CREATE TABLE IF NOT EXISTS iterations (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id),
    n INTEGER NOT NULL,
    prompt TEXT NOT NULL,
    exit_code INTEGER,
    verifier_output TEXT,
    tokens INTEGER,
    created_at TEXT NOT NULL,
    ended_at TEXT
  )
`)
db.run('CREATE INDEX IF NOT EXISTS idx_iterations_run ON iterations(run_id)')

// Migration: runs gained worktree/branch with worktree isolation (P2).
const runColumns = db.query('PRAGMA table_info(runs)').all() as { name: string }[]
if (runColumns.length > 0) {
  if (!runColumns.some((col) => col.name === 'worktree')) {
    db.run('ALTER TABLE runs ADD COLUMN worktree TEXT')
  }
  if (!runColumns.some((col) => col.name === 'branch')) {
    db.run('ALTER TABLE runs ADD COLUMN branch TEXT')
  }
}

// Migration: iterations gained agent_output for run observability.
const iterationColumns = db.query('PRAGMA table_info(iterations)').all() as {
  name: string
}[]
if (iterationColumns.length > 0 && !iterationColumns.some((col) => col.name === 'agent_output')) {
  db.run('ALTER TABLE iterations ADD COLUMN agent_output TEXT')
}
