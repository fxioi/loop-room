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
