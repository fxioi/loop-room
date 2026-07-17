import type { Board, CreateBoardInput, Project, UpdateBoardInput } from '@loop-room/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/api/client'

export const useBoardsStore = defineStore('boards', () => {
  const boards = ref<Board[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const viewingArchived = ref(false)
  const currentProject = ref<Project | null>(null)
  const projectError = ref<string | null>(null)
  let loadedKey: string | null = null

  async function loadProject(projectId: string): Promise<void> {
    projectError.value = null
    try {
      currentProject.value = await api.getProject(projectId)
    }
    catch (e) {
      currentProject.value = null
      projectError.value = e instanceof Error ? e.message : String(e)
    }
  }

  async function fetchAll(projectId: string, force = false): Promise<void> {
    const key = `${projectId}:${viewingArchived.value}`
    if (!force && loadedKey === key) return
    loading.value = true
    error.value = null
    try {
      boards.value = await api.listBoards(projectId, viewingArchived.value)
      loadedKey = key
    }
    catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
    finally {
      loading.value = false
    }
  }

  async function setViewingArchived(projectId: string, archived: boolean): Promise<void> {
    if (viewingArchived.value === archived) return
    viewingArchived.value = archived
    await fetchAll(projectId, true)
  }

  async function create(projectId: string, input: CreateBoardInput): Promise<Board> {
    const board = await api.createBoard(projectId, input)
    if (!viewingArchived.value) boards.value = [...boards.value, board]
    return board
  }

  async function update(id: string, input: UpdateBoardInput): Promise<Board> {
    const board = await api.updateBoard(id, input)
    boards.value = boards.value.map((b) => (b.id === id ? board : b))
    return board
  }

  async function archive(id: string): Promise<void> {
    await api.archiveBoard(id)
    boards.value = boards.value.filter((b) => b.id !== id)
  }

  async function unarchive(id: string): Promise<void> {
    await api.unarchiveBoard(id)
    boards.value = boards.value.filter((b) => b.id !== id)
  }

  return {
    boards,
    loading,
    error,
    viewingArchived,
    currentProject,
    projectError,
    loadProject,
    fetchAll,
    setViewingArchived,
    create,
    update,
    archive,
    unarchive,
  }
})
