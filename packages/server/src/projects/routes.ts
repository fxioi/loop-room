import { createBoardSchema, createProjectSchema, updateProjectSchema } from '@loop-room/shared'
import { Hono } from 'hono'
import * as boardStore from '../boards/store'
import { projectHasActiveRun } from '../runner/engine'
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
    if (store.getProject(c.req.param('id'))?.archivedAt) {
      return c.json({ error: 'Archived projects are read-only' }, 409)
    }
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
    if (projectHasActiveRun(c.req.param('id'))) {
      return c.json({ error: 'Cannot archive a project with an active run' }, 409)
    }
    const project = store.archiveProject(c.req.param('id'))
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
  .post('/:id/unarchive', (c) => {
    const project = store.unarchiveProject(c.req.param('id'))
    if (!project) return c.json({ error: 'Project not found' }, 404)
    return c.json(project)
  })
  .get('/:projectId/boards', (c) => {
    if (!store.getProject(c.req.param('projectId'))) {
      return c.json({ error: 'Project not found' }, 404)
    }
    return c.json(
      boardStore.listBoards(c.req.param('projectId'), c.req.query('archived') === 'true'),
    )
  })
  .post('/:projectId/boards', async (c) => {
    const project = store.getProject(c.req.param('projectId'))
    if (!project) {
      return c.json({ error: 'Project not found' }, 404)
    }
    if (project.archivedAt) {
      return c.json({ error: 'Archived projects are read-only' }, 409)
    }
    const body = await c.req.json().catch(() => null)
    const parsed = createBoardSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.issues }, 400)
    }
    return c.json(boardStore.insertBoard(c.req.param('projectId'), parsed.data), 201)
  })
