import { updateBoardSchema } from '@loop-room/shared'
import { Hono } from 'hono'
import * as store from './store'

export const boardsApi = new Hono()
  .get('/:id', (c) => {
    const board = store.getBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .patch('/:id', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = updateBoardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const board = store.updateBoard(c.req.param('id'), parsed.data)
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .post('/:id/archive', (c) => {
    const board = store.archiveBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
  .post('/:id/unarchive', (c) => {
    const board = store.unarchiveBoard(c.req.param('id'))
    if (!board) return c.json({ error: 'Board not found' }, 404)
    return c.json(board)
  })
