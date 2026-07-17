import { createProjectSchema, updateProjectSchema } from '@loop-room/shared'
import { Hono } from 'hono'
import * as store from './store'

export const projectsApi = new Hono()
  .get('/', (c) => c.json(store.listProjects(c.req.query('archived') === 'true')))
  .post('/', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = createProjectSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    return c.json(store.insertProject(parsed.data), 201)
  })
  .get('/:id', (c) => {
    const project = store.getProject(c.req.param('id'))
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
  .patch('/:id', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = updateProjectSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    const project = store.updateProject(c.req.param('id'), parsed.data)
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
  .post('/:id/archive', (c) => {
    const project = store.archiveProject(c.req.param('id'))
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
  .post('/:id/unarchive', (c) => {
    const project = store.unarchiveProject(c.req.param('id'))
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
