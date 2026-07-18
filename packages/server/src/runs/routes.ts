import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import * as cards from '../cards/store'
import { abortRun, getActivityLines, getRunDetail, notifyCard, reconcileRuns, RunRejected, startRun, subscribe } from '../runner/engine'

export function reconcileAtBoot(): void {
  reconcileRuns()
}

export const runsApi = new Hono()
  .post('/:id/run', async (c) => {
    if (!cards.getCard(c.req.param('id'))) {
      return c.json({ error: 'Card not found' }, 404)
    }
    try {
      const run = await startRun(c.req.param('id'))
      return c.json(run, 201)
    }
    catch (error) {
      if (error instanceof RunRejected) return c.json({ error: error.message }, 409)
      throw error
    }
  })
  .post('/:id/abort', async (c) => {
    if (!(await abortRun(c.req.param('id')))) {
      return c.json({ error: 'No active run for this card' }, 409)
    }
    return c.body(null, 204)
  })
  .get('/:id/run', (c) => c.json(getRunDetail(c.req.param('id'))))
  .get('/:id/activity', (c) => c.json({ lines: getActivityLines(c.req.param('id')) }))

export const boardEventsApi = new Hono().get('/:boardId/events', (c) => {
  const boardId = c.req.param('boardId')
  return streamSSE(c, async (stream) => {
    const unsubscribe = subscribe(boardId, (event) => {
      void stream.writeSSE({ data: JSON.stringify(event) })
    })
    // Heartbeat: keeps the connection under Bun.serve's idle timeout.
    const heartbeat = setInterval(() => {
      void stream.writeSSE({ event: 'ping', data: '{}' })
    }, 25_000)
    stream.onAbort(() => {
      clearInterval(heartbeat)
      unsubscribe()
    })
    await new Promise<void>(() => undefined)
  })
})

export const completeApi = new Hono().post('/:id/complete', (c) => {
  const card = cards.getCard(c.req.param('id'))
  if (!card || card.archivedAt) return c.json({ error: 'Card not found' }, 404)
  if (card.status !== 'review') {
    return c.json({ error: `Card must be in review (currently ${card.status})` }, 409)
  }
  cards.setCardStatus(card.id, 'done')
  notifyCard(card.id)
  return c.json(cards.getCard(card.id))
})
