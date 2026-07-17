import type { CreateProjectInput, Project, UpdateProjectInput } from '@loop-room/shared'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const data = (await res.json()) as { error?: string }
      if (data?.error) message = data.error
    }
    catch {
      // keep HTTP status message
    }
    throw new Error(message)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  listProjects: (archived = false) =>
    request<Project[]>(archived ? '/api/projects?archived=true' : '/api/projects'),
  createProject: (input: CreateProjectInput) =>
    request<Project>('/api/projects', { method: 'POST', ...json(input) }),
  updateProject: (id: string, input: UpdateProjectInput) =>
    request<Project>(`/api/projects/${id}`, { method: 'PATCH', ...json(input) }),
  archiveProject: (id: string) =>
    request<Project>(`/api/projects/${id}/archive`, { method: 'POST' }),
  unarchiveProject: (id: string) =>
    request<Project>(`/api/projects/${id}/unarchive`, { method: 'POST' }),
}
