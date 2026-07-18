import type {
  ActivityBacklog,
  CreateBoardInput,
  CreateCardInput,
  CreateProjectInput,
  Project,
  Board,
  Card,
  MoveCardInput,
  Run,
  RunDetail,
  UpdateBoardInput,
  UpdateCardInput,
  UpdateProjectInput,
} from '@loop-room/shared'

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
  getProject: (id: string) => request<Project>(`/api/projects/${id}`),
  createProject: (input: CreateProjectInput) =>
    request<Project>('/api/projects', { method: 'POST', ...json(input) }),
  updateProject: (id: string, input: UpdateProjectInput) =>
    request<Project>(`/api/projects/${id}`, { method: 'PATCH', ...json(input) }),
  archiveProject: (id: string) =>
    request<Project>(`/api/projects/${id}/archive`, { method: 'POST' }),
  unarchiveProject: (id: string) =>
    request<Project>(`/api/projects/${id}/unarchive`, { method: 'POST' }),

  listBoards: (projectId: string, archived = false) =>
    request<Board[]>(
      `/api/projects/${projectId}/boards${archived ? '?archived=true' : ''}`,
    ),
  createBoard: (projectId: string, input: CreateBoardInput) =>
    request<Board>(`/api/projects/${projectId}/boards`, {
      method: 'POST',
      ...json(input),
    }),
  updateBoard: (id: string, input: UpdateBoardInput) =>
    request<Board>(`/api/boards/${id}`, { method: 'PATCH', ...json(input) }),
  archiveBoard: (id: string) =>
    request<Board>(`/api/boards/${id}/archive`, { method: 'POST' }),
  unarchiveBoard: (id: string) =>
    request<Board>(`/api/boards/${id}/unarchive`, { method: 'POST' }),

  getBoard: (id: string) => request<Board>(`/api/boards/${id}`),
  listCards: (boardId: string, archived = false) =>
    request<Card[]>(
      `/api/boards/${boardId}/cards${archived ? '?archived=true' : ''}`,
    ),
  createCard: (boardId: string, input: CreateCardInput) =>
    request<Card>(`/api/boards/${boardId}/cards`, { method: 'POST', ...json(input) }),
  updateCard: (id: string, input: UpdateCardInput) =>
    request<Card>(`/api/cards/${id}`, { method: 'PATCH', ...json(input) }),
  moveCard: (id: string, input: MoveCardInput) =>
    request<Card>(`/api/cards/${id}/move`, { method: 'POST', ...json(input) }),
  archiveCard: (id: string) =>
    request<Card>(`/api/cards/${id}/archive`, { method: 'POST' }),
  unarchiveCard: (id: string) =>
    request<Card>(`/api/cards/${id}/unarchive`, { method: 'POST' }),

  startRun: (id: string) => request<Run>(`/api/cards/${id}/run`, { method: 'POST' }),
  abortRun: (id: string) => request<void>(`/api/cards/${id}/abort`, { method: 'POST' }),
  getRunDetail: (id: string) => request<RunDetail>(`/api/cards/${id}/run`),
  getActivity: (id: string) => request<ActivityBacklog>(`/api/cards/${id}/activity`),
  completeCard: (id: string) =>
    request<Card>(`/api/cards/${id}/complete`, { method: 'POST' }),
}
