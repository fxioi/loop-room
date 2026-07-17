import type { Board, CreateBoardInput, UpdateBoardInput } from '@loop-room/shared'
import { db } from '../db'

interface BoardRow {
  id: string
  project_id: string
  name: string
  description: string | null
  auto_dispatch: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

function toBoard(row: BoardRow): Board {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    description: row.description,
    autoDispatch: row.auto_dispatch === 1,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** Boards of a project in plan order (oldest first). */
export function listBoards(projectId: string, archived = false): Board[] {
  const rows = db
    .query(
      `SELECT * FROM boards
       WHERE project_id = ? AND archived_at IS ${archived ? 'NOT NULL' : 'NULL'}
       ORDER BY created_at ASC`,
    )
    .all(projectId) as BoardRow[]
  return rows.map(toBoard)
}

export function getBoard(id: string): Board | null {
  const row = db.query('SELECT * FROM boards WHERE id = ?').get(id) as
    | BoardRow
    | null
    | undefined
  return row ? toBoard(row) : null
}

export function insertBoard(projectId: string, input: CreateBoardInput): Board {
  const now = new Date().toISOString()
  const board: Board = {
    id: crypto.randomUUID(),
    projectId,
    name: input.name,
    description: input.description ?? null,
    autoDispatch: false,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  db.query(
    'INSERT INTO boards (id, project_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(board.id, projectId, board.name, board.description, now, now)
  return board
}

export function updateBoard(id: string, patch: UpdateBoardInput): Board | null {
  const current = getBoard(id)
  if (!current) return null
  const next: Board = {
    ...current,
    name: patch.name ?? current.name,
    description:
      patch.description === undefined ? current.description : patch.description,
    autoDispatch: patch.autoDispatch ?? current.autoDispatch,
    updatedAt: new Date().toISOString(),
  }
  db.query(
    'UPDATE boards SET name = ?, description = ?, auto_dispatch = ?, updated_at = ? WHERE id = ?',
  ).run(next.name, next.description, next.autoDispatch ? 1 : 0, next.updatedAt, id)
  return next
}

/** Sets archived_at. Idempotent like the project counterpart. */
export function archiveBoard(id: string): Board | null {
  const current = getBoard(id)
  if (!current) return null
  if (current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE boards SET archived_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
  return { ...current, archivedAt: now, updatedAt: now }
}

export function unarchiveBoard(id: string): Board | null {
  const current = getBoard(id)
  if (!current) return null
  if (!current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE boards SET archived_at = NULL, updated_at = ? WHERE id = ?').run(now, id)
  return { ...current, archivedAt: null, updatedAt: now }
}
