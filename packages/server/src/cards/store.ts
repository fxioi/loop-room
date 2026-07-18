import type {
  Card,
  CardStatus,
  CreateCardInput,
  HumanStatus,
  MoveCardInput,
  UpdateCardInput,
} from '@loop-room/shared'
import { DEFAULT_CARD_BUDGET, HUMAN_STATUSES } from '@loop-room/shared'
import { db } from '../db'

interface CardRow {
  id: string
  board_id: string
  title: string
  goal: string | null
  category: string | null
  status: string
  position: number
  done_condition: string
  max_iterations: number
  max_tokens: number
  max_minutes: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

function toCard(row: CardRow): Card {
  return {
    id: row.id,
    boardId: row.board_id,
    title: row.title,
    goal: row.goal,
    category: row.category,
    status: row.status as CardStatus,
    position: row.position,
    doneCondition: JSON.parse(row.done_condition) as string[],
    maxIterations: row.max_iterations,
    maxTokens: row.max_tokens,
    maxMinutes: row.max_minutes,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** All cards of a board, column-ordered. Archived cards via archived=true. */
export function listCards(boardId: string, archived = false): Card[] {
  const rows = db
    .query(
      `SELECT * FROM cards
       WHERE board_id = ? AND archived_at IS ${archived ? 'NOT NULL' : 'NULL'}
       ORDER BY status, position ASC`,
    )
    .all(boardId) as CardRow[]
  return rows.map(toCard)
}

export function getCard(id: string): Card | null {
  const row = db.query('SELECT * FROM cards WHERE id = ?').get(id) as
    | CardRow
    | null
    | undefined
  return row ? toCard(row) : null
}

export function insertCard(boardId: string, input: CreateCardInput): Card {
  const now = new Date().toISOString()
  const top = db
    .query(
      `SELECT COALESCE(MAX(position), -1) AS top FROM cards
       WHERE board_id = ? AND status = 'backlog' AND archived_at IS NULL`,
    )
    .get(boardId) as { top: number }
  const id = crypto.randomUUID()
  db.query(
    `INSERT INTO cards
       (id, board_id, title, goal, category, status, position, done_condition,
        max_iterations, max_tokens, max_minutes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'backlog', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    boardId,
    input.title,
    input.goal ?? null,
    input.category ?? null,
    top.top + 1,
    JSON.stringify(input.doneCondition ?? []),
    input.maxIterations ?? DEFAULT_CARD_BUDGET.maxIterations,
    input.maxTokens ?? DEFAULT_CARD_BUDGET.maxTokens,
    input.maxMinutes ?? DEFAULT_CARD_BUDGET.maxMinutes,
    now,
    now,
  )
  return getCard(id) as Card
}

export function updateCard(id: string, patch: UpdateCardInput): Card | null {
  const current = getCard(id)
  if (!current) return null
  const next: Card = {
    ...current,
    title: patch.title ?? current.title,
    goal: patch.goal === undefined ? current.goal : patch.goal,
    category: patch.category === undefined ? current.category : patch.category,
    doneCondition: patch.doneCondition ?? current.doneCondition,
    maxIterations: patch.maxIterations ?? current.maxIterations,
    maxTokens: patch.maxTokens ?? current.maxTokens,
    maxMinutes: patch.maxMinutes ?? current.maxMinutes,
    updatedAt: new Date().toISOString(),
  }
  db.query(
    `UPDATE cards SET title = ?, goal = ?, category = ?, done_condition = ?,
       max_iterations = ?, max_tokens = ?, max_minutes = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    next.title,
    next.goal,
    next.category,
    JSON.stringify(next.doneCondition),
    next.maxIterations,
    next.maxTokens,
    next.maxMinutes,
    next.updatedAt,
    id,
  )
  return next
}

/**
 * Moves a card between the human columns (backlog/ready) or reorders it
 * inside one, then reindexes both columns. Human overrides blocked/review
 * back to ready are allowed; runner-owned statuses stay unreachable.
 */
export function moveCard(id: string, input: MoveCardInput): Card | null | 'invalid' {
  const card = getCard(id)
  if (!card || card.archivedAt) return null

  const allowed: Record<string, HumanStatus[]> = {
    backlog: ['backlog', 'ready'],
    ready: ['backlog', 'ready'],
    blocked: ['ready'],
    review: ['ready'],
  }
  if (!allowed[card.status]?.includes(input.status)) return 'invalid'

  const columns: Record<HumanStatus, Card[]> = { backlog: [], ready: [] }
  for (const status of HUMAN_STATUSES) {
    const rows = db
      .query(
        `SELECT * FROM cards
         WHERE board_id = ? AND status = ? AND archived_at IS NULL AND id != ?
         ORDER BY position ASC`,
      )
      .all(card.boardId, status, id) as CardRow[]
    columns[status] = rows.map(toCard)
  }

  const target = columns[input.status]
  const clamped = Math.max(0, Math.min(input.index, target.length))
  target.splice(clamped, 0, card)

  const now = new Date().toISOString()
  for (const status of HUMAN_STATUSES) {
    columns[status].forEach((entry, index) => {
      db.query(
        `UPDATE cards SET status = ?, position = ?,
           updated_at = CASE WHEN id = ? THEN ? ELSE updated_at END
         WHERE id = ?`,
      ).run(status, index, entry.id, now, entry.id)
    })
  }
  return getCard(id)
}

/** Direct status write used by the loop engine; broadcasts stay in the engine.
 * Archived cards are read-only — the guard is defense in depth (LR-H3). */
export function setCardStatus(id: string, status: CardStatus): void {
  db.query('UPDATE cards SET status = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL').run(
    status,
    new Date().toISOString(),
    id,
  )
}

export function archiveCard(id: string): Card | null {
  const current = getCard(id)
  if (!current) return null
  if (current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE cards SET archived_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
  return { ...current, archivedAt: now, updatedAt: now }
}

export function unarchiveCard(id: string): Card | null {
  const current = getCard(id)
  if (!current) return null
  if (!current.archivedAt) return current
  const now = new Date().toISOString()
  db.query('UPDATE cards SET archived_at = NULL, updated_at = ? WHERE id = ?').run(now, id)
  return { ...current, archivedAt: null, updatedAt: now }
}
