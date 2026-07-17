import type { HealthStatus } from '@loop-room/shared'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { boardsApi } from './boards/routes'
import { cardsApi } from './cards/routes'
import { projectsApi } from './projects/routes'
import { boardEventsApi, completeApi, reconcileAtBoot, runsApi } from './runs/routes'

const app = new Hono()

// API routes mount under /api; feature modules plug in here later.
const api = new Hono().get('/health', (c) => {
  const body: HealthStatus = {
    status: 'ok',
    service: 'loop-room-server',
    timestamp: new Date().toISOString(),
  }
  return c.json(body)
})
api.route('/projects', projectsApi)
api.route('/boards', boardsApi)
api.route('/cards', cardsApi)
api.route('/cards', runsApi)
api.route('/cards', completeApi)
api.route('/boards', boardEventsApi)
app.route('/api', api)

reconcileAtBoot()

// Production: serve the built web bundle (packages/web/dist) with SPA fallback.
// Skipped when dist is missing (pure dev), so API 404 responses stay intact.
const webDist = resolve(import.meta.dir, '../../web/dist')
if (existsSync(webDist)) {
  app.use('/*', serveStatic({ root: webDist }))
  app.get('*', async (c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Not Found' }, 404)
    }
    return c.html(await Bun.file(resolve(webDist, 'index.html')).text())
  })
}

const port = Number(process.env.PORT ?? 3000)
console.log(`[server] listening on http://localhost:${port}`)

export default {
  port,
  idleTimeout: 255,
  fetch: app.fetch,
}
