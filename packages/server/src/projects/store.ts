import type { CreateProjectInput, Project, UpdateProjectInput } from '@loop-room/shared'
import { db } from '../db'

interface ProjectRow {
  id: string
  name: string
  path: string
  description: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    description: row.description,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** Lists active projects by default; pass archived=true for the archive box. */
export function listProjects(archived = false): Project[] {
  const rows = db
    .query(
      `SELECT * FROM projects
       WHERE archived_at IS ${archived ? 'NOT NULL' : 'NULL'}
       ORDER BY created_at DESC`,
    )
    .all() as ProjectRow[]
  return rows.map(toProject)
}

export function getProject(id: string): Project | null {
  const row = db.query('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | null
    | undefined
  return row ? toProject(row) : null
}

export function insertProject(input: CreateProjectInput): Project {
  const now = new Date().toISOString()
  const project: Project = {
    id: crypto.randomUUID(),
    name: input.name,
    path: input.path,
    description: input.description ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  db.query(
    'INSERT INTO projects (id, name, path, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(project.id, project.name, project.path, project.description, now, now)
  return project
}

export function updateProject(id: string, patch: UpdateProjectInput): Project | null {
  const current = getProject(id)
  if (!current) return null
  const next: Project = {
    ...current,
    name: patch.name ?? current.name,
    path: patch.path ?? current.path,
    description:
      patch.description === undefined ? current.description : patch.description,
    updatedAt: new Date().toISOString(),
  }
  db.query(
    'UPDATE projects SET name = ?, path = ?, description = ?, updated_at = ? WHERE id = ?',
  ).run(next.name, next.path, next.description, next.updatedAt, id)
  return next
}

/** Sets archived_at. Idempotent: archiving an archived project returns it unchanged. */
export function archiveProject(id: string): Project | null {
  const current = getProject(id)
  if (!current) return null
  if (current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?').run(
    now,
    now,
    id,
  )
  return { ...current, archivedAt: now, updatedAt: now }
}

/** Clears archived_at. Idempotent like its counterpart. */
export function unarchiveProject(id: string): Project | null {
  const current = getProject(id)
  if (!current) return null
  if (!current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE projects SET archived_at = NULL, updated_at = ? WHERE id = ?').run(
    now,
    id,
  )
  return { ...current, archivedAt: null, updatedAt: now }
}
