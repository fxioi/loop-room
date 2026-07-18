import { updateBoardSchema, createCardSchema } from '@loop-room/shared'
import { Hono } from 'hono'
import * as cardStore from '../cards/store'
import { boardHasActiveRun, maybeDispatch, notifyCard } from '../runner/engine'
import * as store from './store'

export const boardsApi = new Hono()
  .get('/:id', (c) => {
    const board = store.getBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .patch('/:id', async (c) => {
    if (store.getBoard(c.req.param('id'))?.archivedAt) {
      return c.json({ error: 'Archived boards are read-only' }, 409)
    }
    const body = await c.req.json().catch(() => null)
    const parsed = updateBoardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const board = store.updateBoard(c.req.param('id'), parsed.data)
    if (!board) return c.json({ error: 'Board not found' }, 404)
    if (board.autoDispatch) void maybeDispatch(board.id)
    return c.json(board)
  })
  .post('/:id/archive', (c) => {
    if (boardHasActiveRun(c.req.param('id'))) {
      return c.json({ error: 'Cannot archive a board with an active run' }, 409)
    }
    const board = store.archiveBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .post('/:id/unarchive', (c) => {
    const board = store.unarchiveBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .get('/:boardId/cards', (c) => {
    if (!store.getBoard(c.req.param('boardId'))) {
      return c.json({ error: 'Board not found' }, 404)
    }
    return c.json(
      cardStore.listCards(c.req.param('boardId'), c.req.query('archived') === 'true'),
    )
  })
  .post('/:boardId/cards', async (c) => {
    const board = store.getBoard(c.req.param('boardId'))
    if (!board) {
      return c.json({ error: 'Board not found' }, 404)
    }
    if (board.archivedAt) {
      return c.json({ error: 'Archived boards are read-only' }, 409)
    }
    const body = await c.req.json().catch(() => null)
    const parsed = createCardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const card = cardStore.insertCard(c.req.param('boardId'), parsed.data)
    notifyCard(card.id)
    return c.json(card, 201)
  })
