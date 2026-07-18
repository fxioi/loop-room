import { moveCardSchema, updateCardSchema } from '@loop-room/shared'
import { Hono } from 'hono'
import { clearAutoSkip, hasActiveRun, maybeDispatch, notifyCard } from '../runner/engine'
import * as store from './store'

export const cardsApi = new Hono()
  .get('/:id', (c) => {
    const card = store.getCard(c.req.param('id'))
    if (!card) return c.json({ error: 'Card not found' }, 404)
    return c.json(card)
  })
  .patch('/:id', async (c) => {
    if (store.getCard(c.req.param('id'))?.archivedAt) {
      return c.json({ error: 'Archived cards are read-only' }, 409)
    }
    const body = await c.req.json().catch(() => null)
    const parsed = updateCardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const card = store.updateCard(c.req.param('id'), parsed.data)
    if (!card) return c.json({ error: 'Card not found' }, 404)
    return c.json(card)
  })
  .post('/:id/move', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = moveCardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const card = store.moveCard(c.req.param('id'), parsed.data)
    if (!card) return c.json({ error: 'Card not found' }, 404)
    if (card === 'invalid') return c.json({ error: 'Transition not allowed' }, 409)
    notifyCard(card.id)
    if (card.status === 'ready') {
      clearAutoSkip(card.id)
      void maybeDispatch(card.boardId)
    }
    return c.json(card)
  })
  .post('/:id/archive', (c) => {
    if (hasActiveRun(c.req.param('id'))) {
      return c.json({ error: 'Cannot archive a card with an active run' }, 409)
    }
    const card = store.archiveCard(c.req.param('id'))
    if (!card) return c.json({ error: 'Card not found' }, 404)
    notifyCard(card.id)
    return c.json(card)
  })
  .post('/:id/unarchive', (c) => {
    const card = store.unarchiveCard(c.req.param('id'))
    if (!card) return c.json({ error: 'Card not found' }, 404)
    notifyCard(card.id)
    return c.json(card)
  })
