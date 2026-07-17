import type { CreateProjectInput, Project, UpdateProjectInput } from '@loop-room/shared'
import { db } from '../db'

interface ProjectRow {
  id: string
  name: string
  path: string
  description: string | null
  created_at: string
  updated_at: string
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listProjects(): Project[] {
  const rows = db
    .query('SELECT * FROM projects ORDER BY created_at DESC')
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

export function deleteProject(id: string): boolean {
  const result = db.query('DELETE FROM projects WHERE id = ?').run(id)
  return result.changes > 0
}
