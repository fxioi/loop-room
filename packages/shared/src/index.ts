import { z } from 'zod'

/**
 * API contract types shared between server and web.
 * Card / board / loop-config schemas live here too, so both sides import
 * from a single source of truth.
 */

/** Response body of GET /api/health. */
export interface HealthStatus {
  status: 'ok'
  service: string
  timestamp: string
}

/** A managed vibe coding project. */
export interface Project {
  id: string
  name: string
  path: string
  description: string | null
  /** ISO timestamp when archived; null while active. */
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

const nameField = z.string().trim().min(1, 'Name is required').max(120)
const pathField = z.string().trim().min(1, 'Path is required').max(500)
const descriptionField = z.string().trim().max(2000)

/** A kanban board inside a project — groups cards by plan or stage. */
export interface Board {
  id: string
  projectId: string
  name: string
  description: string | null
  /** ISO timestamp when archived; null while active. */
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

/** POST /api/projects/:projectId/boards body. */
export const createBoardSchema = z.object({
  name: nameField,
  description: descriptionField.optional(),
})
export type CreateBoardInput = z.infer<typeof createBoardSchema>

/** PATCH /api/boards/:id body. Null description clears the field. */
export const updateBoardSchema = z
  .object({
    name: nameField.optional(),
    description: descriptionField.nullish(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field is required',
  })
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>

/** POST /api/projects body. */
export const createProjectSchema = z.object({
  name: nameField,
  path: pathField,
  description: descriptionField.optional(),
})
export type CreateProjectInput = z.infer<typeof createProjectSchema>

/** PATCH /api/projects/:id body. Null description clears the field. */
export const updateProjectSchema = z
  .object({
    name: nameField.optional(),
    path: pathField.optional(),
    description: descriptionField.nullish(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field is required',
  })
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>
