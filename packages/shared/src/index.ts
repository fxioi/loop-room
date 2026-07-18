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
  /** When on, the dispatcher auto-runs ready cards (with verifiers) serially. */
  autoDispatch: boolean
  /** ISO timestamp when archived; null while active. */
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

/**
 * The fixed loop state machine — plan-A columns.
 * backlog/ready are human-managed; the rest are owned by the (future)
 * runner and driven by external verifier exit codes, never by the model.
 */
export const CARD_STATUSES = [
  'backlog',
  'ready',
  'running',
  'verifying',
  'review',
  'blocked',
  'done',
] as const
export type CardStatus = (typeof CARD_STATUSES)[number]

/** Statuses a human may move cards between today. */
export const HUMAN_STATUSES = ['backlog', 'ready'] as const
export type HumanStatus = (typeof HUMAN_STATUSES)[number]

export const DEFAULT_CARD_BUDGET = {
  maxIterations: 8,
  maxTokens: 500_000,
  maxMinutes: 45,
} as const

/** A card is an executable loop spec, not a plain todo. */
export interface Card {
  id: string
  boardId: string
  title: string
  /** Task goal handed to the agent. */
  goal: string | null
  /** Free-form category label; the category panel is future work. */
  category: string | null
  status: CardStatus
  /** Ordering inside the status column, 0-based and reindexed on move. */
  position: number
  /** External verifier commands; a card without any cannot auto-run. */
  doneCondition: string[]
  maxIterations: number
  maxTokens: number
  maxMinutes: number
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

const commandList = z.array(z.string().trim().min(1).max(500)).max(20)
const budgetFields = {
  maxIterations: z.number().int().min(1).max(50),
  maxTokens: z.number().int().min(1000).max(10_000_000),
  maxMinutes: z.number().int().min(1).max(600),
}

/** POST /api/boards/:boardId/cards body. */
export const createCardSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  goal: z.string().trim().max(10_000).optional(),
  category: z.string().trim().max(60).optional(),
  doneCondition: commandList.optional(),
  maxIterations: budgetFields.maxIterations.optional(),
  maxTokens: budgetFields.maxTokens.optional(),
  maxMinutes: budgetFields.maxMinutes.optional(),
})
export type CreateCardInput = z.infer<typeof createCardSchema>

/** PATCH /api/cards/:id body. Null clears goal/category. Status moves via /move only. */
export const updateCardSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    goal: z.string().trim().max(10_000).nullish(),
    category: z.string().trim().max(60).nullish(),
    doneCondition: commandList.optional(),
    maxIterations: budgetFields.maxIterations.optional(),
    maxTokens: budgetFields.maxTokens.optional(),
    maxMinutes: budgetFields.maxMinutes.optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field is required',
  })
export type UpdateCardInput = z.infer<typeof updateCardSchema>

/** POST /api/cards/:id/move body. */
export const moveCardSchema = z.object({
  status: z.enum(HUMAN_STATUSES),
  index: z.number().int().min(0).max(10_000),
})
export type MoveCardInput = z.infer<typeof moveCardSchema>

/* ---------- loop runs ---------- */

export const RUN_OUTCOMES = ['active', 'passed', 'blocked', 'aborted', 'error'] as const
export type RunOutcome = (typeof RUN_OUTCOMES)[number]

/** One autonomous loop execution of a card. */
export interface Run {
  id: string
  cardId: string
  boardId: string
  pid: number | null
  status: RunOutcome
  /** Why a run blocked/errored (budget trip, repeated failure, crash). */
  reason: string | null
  iterations: number
  tokens: number
  /** Isolated worktree the run executed in (null for legacy in-place runs). */
  worktree: string | null
  /** Branch backing the worktree, kept for human review/merge. */
  branch: string | null
  startedAt: string
  endedAt: string | null
}

/** One prompt-verify cycle inside a run. */
export interface Iteration {
  id: string
  runId: string
  n: number
  prompt: string
  /** The agent's final message for this iteration (truncated to 4000 chars). */
  agentOutput: string | null
  exitCode: number | null
  verifierOutput: string | null
  tokens: number | null
  createdAt: string
  endedAt: string | null
}

/** GET /api/cards/:id/run response. */
export interface RunDetail {
  run: Run | null
  iterations: Iteration[]
}

/** SSE payload on /api/boards/:boardId/events. */
export type BoardEvent =
  | { type: 'card'; card: Card }
  | { type: 'iteration'; cardId: string }
  | { type: 'notice'; message: string }
  | { type: 'activity'; cardId: string; lines: ActivityLine[] }

/** One display line of the unified loop timeline (live stream). */
export interface ActivityLine {
  ts: string
  kind: 'tool' | 'text' | 'think' | 'sys' | 'error'
  text: string
}

/** GET /api/cards/:id/activity response — buffered lines of the active run. */
export interface ActivityBacklog {
  lines: ActivityLine[]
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
    autoDispatch: z.boolean().optional(),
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
