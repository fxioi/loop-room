import type {
  Board,
  Card,
  CreateCardInput,
  MoveCardInput,
  UpdateCardInput,
} from '@loop-room/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/api/client'

export const useCardsStore = defineStore('cards', () => {
  const cards = ref<Card[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const viewingArchived = ref(false)
  const currentBoard = ref<Board | null>(null)
  const boardError = ref<string | null>(null)
  let loadedKey: string | null = null

  async function loadBoard(boardId: string): Promise<void> {
    boardError.value = null
    try {
      currentBoard.value = await api.getBoard(boardId)
    }
    catch (e) {
      currentBoard.value = null
      boardError.value = e instanceof Error ? e.message : String(e)
    }
  }

  async function fetchAll(boardId: string, force = false): Promise<void> {
    const key = `${boardId}:${viewingArchived.value}`
    if (!force && loadedKey === key) return
    loading.value = true
    error.value = null
    try {
      cards.value = await api.listCards(boardId, viewingArchived.value)
      loadedKey = key
    }
    catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
    finally {
      loading.value = false
    }
  }

  async function setViewingArchived(boardId: string, archived: boolean): Promise<void> {
    if (viewingArchived.value === archived) return
    viewingArchived.value = archived
    await fetchAll(boardId, true)
  }

  async function create(boardId: string, input: CreateCardInput): Promise<Card> {
    const card = await api.createCard(boardId, input)
    if (!viewingArchived.value) cards.value = [...cards.value, card]
    return card
  }

  async function update(id: string, input: UpdateCardInput): Promise<Card> {
    const card = await api.updateCard(id, input)
    cards.value = cards.value.map((c) => (c.id === id ? card : c))
    return card
  }

  /** Move/reorder, then resync the board (positions shift across columns). */
  async function move(boardId: string, id: string, input: MoveCardInput): Promise<void> {
    await api.moveCard(id, input)
    await fetchAll(boardId, true)
  }

  async function archive(id: string): Promise<void> {
    await api.archiveCard(id)
    cards.value = cards.value.filter((c) => c.id !== id)
  }

  async function unarchive(id: string): Promise<void> {
    await api.unarchiveCard(id)
    cards.value = cards.value.filter((c) => c.id !== id)
  }

  return {
    cards,
    loading,
    error,
    viewingArchived,
    currentBoard,
    boardError,
    loadBoard,
    fetchAll,
    setViewingArchived,
    create,
    update,
    move,
    archive,
    unarchive,
  }
})
