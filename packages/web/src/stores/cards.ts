import type {
  ActivityLine,
  Board,
  Card,
  CreateCardInput,
  MoveCardInput,
  UpdateCardInput,
} from '@loop-room/shared'
import { CARD_STATUSES } from '@loop-room/shared'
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

  /** SSE tick: bumps when any iteration lands; run modal refetches on it. */
  const runTick = ref(0)

  /** Live activity lines per card, appended from SSE batches (cap 300). */
  const activityByCard = ref<Record<string, ActivityLine[]>>({})

  function appendActivity(cardId: string, lines: ActivityLine[]): void {
    const current = activityByCard.value[cardId] ?? []
    const next = [...current, ...lines]
    activityByCard.value = {
      ...activityByCard.value,
      [cardId]: next.length > 300 ? next.slice(-300) : next,
    }
  }

  /** Backlog seeding replaces rather than appends (LR-M3). */
  function setActivity(cardId: string, lines: ActivityLine[]): void {
    activityByCard.value = { ...activityByCard.value, [cardId]: lines }
  }

  /** Prune stream memory: one card on settle, everything on view unmount (LR-M9). */
  function pruneActivity(cardId?: string): void {
    if (cardId) {
      const next = { ...activityByCard.value }
      delete next[cardId]
      activityByCard.value = next
    }
    else {
      activityByCard.value = {}
    }
  }

  /** Drops the fetch cache so the next mount refetches (LR-M1). */
  function invalidateBoard(): void {
    loadedKey = null
  }

  /** Upserts a card pushed over SSE, respecting the active/archived view
   * and keeping (status, position) order when they change (LR-M2, LR-L4). */
  function upsertCard(card: Card): void {
    const belongsHere = viewingArchived.value === (card.archivedAt !== null)
    const index = cards.value.findIndex((c) => c.id === card.id)
    if (!belongsHere) {
      if (index >= 0) cards.value = cards.value.filter((c) => c.id !== card.id)
      return
    }
    if (index >= 0) {
      const prev = cards.value[index]
      cards.value = cards.value.map((c) => (c.id === card.id ? card : c))
      if (prev && (prev.status !== card.status || prev.position !== card.position)) {
        cards.value = [...cards.value].sort(
          (a, b) =>
            CARD_STATUSES.indexOf(a.status) - CARD_STATUSES.indexOf(b.status) ||
            a.position - b.position,
        )
      }
    }
    else {
      cards.value = [...cards.value, card]
    }
  }

  async function setAutoDispatch(flag: boolean): Promise<void> {
    if (!currentBoard.value) return
    currentBoard.value = await api.updateBoard(currentBoard.value.id, {
      autoDispatch: flag,
    })
  }

  async function complete(id: string): Promise<void> {
    const card = await api.completeCard(id)
    upsertCard(card)
  }

  return {
    cards,
    loading,
    error,
    viewingArchived,
    currentBoard,
    boardError,
    runTick,
    activityByCard,
    appendActivity,
    setActivity,
    pruneActivity,
    invalidateBoard,
    loadBoard,
    fetchAll,
    setViewingArchived,
    create,
    update,
    move,
    archive,
    unarchive,
    upsertCard,
    setAutoDispatch,
    complete,
  }
})
