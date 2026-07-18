<script setup lang="ts">
import type { BoardEvent, Card, CardStatus, Project } from '@loop-room/shared'
import { CARD_STATUSES, HUMAN_STATUSES } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/api/client'
import CardDetailModal from '@/components/CardDetailModal.vue'
import CardFormModal from '@/components/CardFormModal.vue'
import { useCardsStore } from '@/stores/cards'
import { useTopbarStore } from '@/stores/topbar'

const route = useRoute()
const boardId = route.params.boardId as string

const store = useCardsStore()
const { cards, loading, error, viewingArchived, currentBoard, boardError } =
  storeToRefs(store)
const topbar = useTopbarStore()

const project = shallowRef<Project | null>(null)

watch(
  [currentBoard, project],
  ([board, proj]) => {
    topbar.setCrumbs([
      { label: 'Projects', to: '/' },
      board
        ? { label: proj?.name ?? '…', to: `/projects/${board.projectId}` }
        : { label: 'Unknown board' },
      ...(board ? [{ label: board.name }] : []),
    ])
  },
  { immediate: true },
)

onMounted(async () => {
  await store.loadBoard(boardId)
  // LR-M1: the view may unmount during these awaits; bail out quietly.
  if (disposed) return
  if (store.currentBoard) {
    project.value = await api.getProject(store.currentBoard.projectId).catch(() => null)
    if (disposed) return
    void store.fetchAll(boardId)
    events = new EventSource(`/api/boards/${boardId}/events`)
    events.onopen = () => {
      sseDown.value = false
      // Resync after a reconnect: events emitted during the gap are lost.
      if (everOpened) void store.fetchAll(boardId, true)
      everOpened = true
    }
    events.onerror = () => {
      sseDown.value = true
    }
    events.onmessage = (message) => {
      let event: BoardEvent
      try {
        event = JSON.parse(message.data) as BoardEvent
      }
      catch {
        return
      }
      if (event.type === 'card') {
        const before = store.cards.find((c) => c.id === event.card.id)
        store.upsertCard(event.card)
        if (event.card.status === 'blocked' && before?.status !== 'blocked') {
          pushToast(`Blocked: ${event.card.title}`, 'blocked')
        }
        // Settled cards no longer need their stream buffer (LR-M9).
        if (before &&
            (before.status === 'running' || before.status === 'verifying') &&
            event.card.status !== 'running' && event.card.status !== 'verifying') {
          store.pruneActivity(event.card.id)
        }
      }
      if (event.type === 'iteration') store.runTick++
      if (event.type === 'notice') pushToast(event.message, 'notice')
      if (event.type === 'activity') store.appendActivity(event.cardId, event.lines)
    }
  }
})

let events: EventSource | null = null
let disposed = false
let everOpened = false
const sseDown = shallowRef(false)
onUnmounted(() => {
  disposed = true
  events?.close()
  events = null
  store.invalidateBoard()
  store.pruneActivity()
})

/* ---------- toasts ---------- */

interface Toast {
  id: number
  text: string
  tone: 'notice' | 'blocked'
}
const toasts = shallowRef<Toast[]>([])
let toastSeq = 0

function pushToast(text: string, tone: Toast['tone']): void {
  const id = ++toastSeq
  toasts.value = [...toasts.value, { id, text, tone }]
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }, 8000)
}

const byStatus = computed<Record<CardStatus, Card[]>>(() => {
  const grouped: Record<CardStatus, Card[]> = {
    backlog: [],
    ready: [],
    running: [],
    verifying: [],
    review: [],
    blocked: [],
    done: [],
  }
  for (const card of cards.value) grouped[card.status].push(card)
  return grouped
})

/* ---------- drag & drop between human columns ---------- */

const dragging = shallowRef<Card | null>(null)
const dropIndex = shallowRef<number | null>(null)
const dropStatus = shallowRef<CardStatus | null>(null)

function canDrag(card?: Card): boolean {
  // Runner-owned statuses are not draggable; blocked/review requeue via the
  // detail modal so drops can never hit a silent 409 (LR-M8).
  if (viewingArchived.value) return false
  if (!card) return true
  return card.status === 'backlog' || card.status === 'ready'
}

function onDragStart(card: Card, event: DragEvent): void {
  if (!canDrag(card)) {
    event.preventDefault()
    return
  }
  dragging.value = card
  event.dataTransfer?.setData('text/plain', card.id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function indexFromPointer(status: CardStatus, event: DragEvent): number {
  const columnCards = byStatus.value[status]
  const elements = Array.from(
    (event.currentTarget as HTMLElement).querySelectorAll('.kcard'),
  )
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i]
    if (!el) continue
    const rect = el.getBoundingClientRect()
    if (event.clientY < rect.top + rect.height / 2) return i
  }
  return columnCards.length
}

function onDragOver(status: CardStatus, event: DragEvent): void {
  if (!dragging.value || !(HUMAN_STATUSES as readonly string[]).includes(status)) return
  event.preventDefault()
  dropStatus.value = status
  dropIndex.value = indexFromPointer(status, event)
}

async function onDrop(status: CardStatus, event: DragEvent): Promise<void> {
  event.preventDefault()
  const card = dragging.value
  clearDrag()
  if (!card || !(HUMAN_STATUSES as readonly string[]).includes(status)) return
  let index = indexFromPointer(status, event)
  if (card.status === status) {
    // indexFromPointer counts the dragged card itself; convert to its
    // without-card position and skip no-op drops.
    const column = byStatus.value[status]
    const currentIndex = column.findIndex((c) => c.id === card.id)
    if (index > currentIndex) index -= 1
    if (index === currentIndex) return
  }
  await store
    .move(boardId, card.id, {
      status: status as 'backlog' | 'ready',
      index,
    })
    .catch((e) => {
      runError.value = e instanceof Error ? e.message : String(e)
    })
}

function clearDrag(): void {
  dragging.value = null
  dropIndex.value = null
  dropStatus.value = null
}

/* ---------- modal ---------- */

const formTarget = shallowRef<Card | 'create' | null>(null)
const detailTarget = shallowRef<Card | null>(null)
const startingRun = shallowRef<string | null>(null)
const runError = shallowRef<string | null>(null)

function openCard(card: Card): void {
  if (viewingArchived.value) return
  detailTarget.value = card
}

function onEditSpec(cardId: string): void {
  const card = store.cards.find((c) => c.id === cardId)
  if (card) formTarget.value = card
}

async function startRun(card: Card, event: MouseEvent): Promise<void> {
  event.stopPropagation()
  startingRun.value = card.id
  runError.value = null
  try {
    await api.startRun(card.id)
  }
  catch (e) {
    runError.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    startingRun.value = null
  }
}
</script>

<template>
  <Teleport to="#topbar-actions">
    <template v-if="!boardError">
      <span class="view-toggle" role="tablist">
        <button
          class="toggle-btn"
          :class="{ active: !viewingArchived }"
          @click="store.setViewingArchived(boardId, false)"
        >
          Active
        </button>
        <button
          class="toggle-btn"
          :class="{ active: viewingArchived }"
          @click="store.setViewingArchived(boardId, true)"
        >
          Archived
        </button>
      </span>
      <button
        class="btn auto-toggle"
        :class="{ on: currentBoard?.autoDispatch }"
        :title="currentBoard?.autoDispatch ? 'Auto-dispatch is on: ready cards run serially' : 'Auto-dispatch is off'"
        @click="store.setAutoDispatch(!currentBoard?.autoDispatch)"
      >
        <span class="dot-pulse" v-if="currentBoard?.autoDispatch" />
        Auto {{ currentBoard?.autoDispatch ? 'on' : 'off' }}
      </button>
      <button v-if="!viewingArchived" class="btn btn-primary" @click="formTarget = 'create'">
        New card
      </button>
    </template>
  </Teleport>

  <div v-if="boardError" class="panel empty">
    <h2>Board not found</h2>
    <p class="muted">This board does not exist or was removed.</p>
    <router-link to="/" class="btn">Back to projects</router-link>
  </div>

  <p v-else-if="loading" class="muted">Loading cards…</p>

  <div v-else-if="error" class="panel empty">
    <p class="muted">Failed to load cards: {{ error }}</p>
    <button class="btn" @click="store.fetchAll(boardId, true)">Retry</button>
  </div>

  <div v-else class="board-scroll">
    <div
      v-for="status in CARD_STATUSES"
      :key="status"
      class="col"
      :class="{
        droppable: dragging && (HUMAN_STATUSES as readonly string[]).includes(status),
        'drop-target': dropStatus === status,
      }"
      @dragover="onDragOver(status, $event)"
      @drop="onDrop(status, $event)"
    >
      <div class="col-head">
        <span class="col-dot" :style="{ background: `var(--st-${status})` }" />
        <span class="col-name">{{ status }}</span>
        <span class="n">{{ byStatus[status].length }}</span>
        <button
          v-if="!viewingArchived && (HUMAN_STATUSES as readonly string[]).includes(status)"
          class="add"
          @click="formTarget = 'create'"
        >
          +
        </button>
      </div>
      <div class="col-body">
        <article
          v-for="(card, i) in byStatus[status]"
          :key="card.id"
          class="kcard panel"
          :class="{
            dragging: dragging?.id === card.id,
            'drop-before':
              dropStatus === status && dropIndex === i && dragging?.id !== card.id,
          }"
          :draggable="canDrag(card)"
          @dragstart="onDragStart(card, $event)"
          @dragend="clearDrag"
          @click="openCard(card)"
        >
          <div class="title">{{ card.title }}</div>
          <div class="meta">
            <span v-if="card.category" class="chip">{{ card.category }}</span>
            <span v-if="card.doneCondition.length === 0" class="badge">no verifier</span>
            <span v-else class="chip mono">{{ card.doneCondition[0] }}<template v-if="card.doneCondition.length > 1"> +{{ card.doneCondition.length - 1 }}</template></span>
            <span class="badge">{{ card.maxIterations }}×{{ Math.round(card.maxTokens / 1000) }}k</span>
            <button
              v-if="!viewingArchived && card.status === 'ready'"
              class="btn btn-sm btn-primary run-btn"
              :disabled="startingRun === card.id || card.doneCondition.length === 0"
              :title="card.doneCondition.length === 0 ? 'Set a done condition first' : 'Run the loop'"
              @click="startRun(card, $event)"
            >
              {{ startingRun === card.id ? 'Starting…' : 'Run' }}
            </button>
          </div>
          <button
            v-if="viewingArchived"
            class="btn btn-sm unarchive"
            @click.stop="store.unarchive(card.id)"
          >
            Unarchive
          </button>
        </article>
        <p v-if="byStatus[status].length === 0" class="col-empty muted">—</p>
      </div>
    </div>
  </div>

  <CardFormModal
    v-if="formTarget !== null"
    :card="formTarget === 'create' ? null : formTarget"
    :board-id="boardId"
    @close="formTarget = null"
  />

  <CardDetailModal
    v-if="detailTarget"
    :card-id="detailTarget.id"
    @close="detailTarget = null"
    @edit="onEditSpec"
  />

  <div class="toast-stack">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="toast"
      :class="toast.tone"
      @click="toasts = toasts.filter((t) => t.id !== toast.id)"
    >
      {{ toast.text }}
    </div>
  </div>

  <div v-if="sseDown" class="sse-banner">
    Live connection lost — retrying…
  </div>

  <div v-if="runError" class="run-error" @click="runError = null">
    {{ runError }}
  </div>
</template>

<style scoped>
.board-scroll {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  overflow-x: auto;
  padding-bottom: 12px;
}

.col {
  width: 280px;
  flex-shrink: 0;
  border-radius: var(--r-card);
  transition: background 0.12s ease;
}
.col.droppable { background: rgb(255 255 255 / 0.015); }
.col.drop-target { background: rgb(228 242 34 / 0.04); }

.col-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 10px;
  font-size: 12px;
  font-weight: 510;
  color: var(--fog);
  text-transform: capitalize;
}
.col-dot { width: 7px; height: 7px; border-radius: 9999px; }
.col-head .n { color: var(--ash); font-family: var(--font-mono); font-size: 11px; }
.col-head .add {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--ash);
  font-size: 14px;
  cursor: pointer;
  padding: 0 4px;
  border-radius: var(--r-input);
}
.col-head .add:hover { color: var(--mist); background: var(--obsidian); }

.col-body { display: flex; flex-direction: column; gap: 8px; min-height: 40px; }
.col-empty { margin: 0; padding: 0 6px; font-size: 12px; }

.kcard {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: pointer;
  border-top: 2px solid transparent;
}
.kcard:hover { border-color: var(--smoke); }
.kcard.dragging { opacity: 0.4; }
.kcard.drop-before { border-top-color: var(--lime); }

.title { font-size: 13px; font-weight: 510; color: var(--mist); line-height: 1.4; }
.meta { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.unarchive { align-self: flex-start; }
.run-btn { margin-left: auto; }

.run-error {
  position: fixed;
  right: 16px;
  bottom: 16px;
  max-width: 420px;
  padding: 10px 14px;
  border-radius: var(--r-input);
  background: rgb(235 87 87 / 0.12);
  border: 1px solid rgb(235 87 87 / 0.4);
  color: var(--red);
  font-size: 12px;
  cursor: pointer;
  z-index: 40;
}

.auto-toggle.on { border-color: rgb(228 242 34 / 0.4); color: var(--bone); }

.toast-stack {
  position: fixed;
  right: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 40;
}
.toast {
  max-width: 420px;
  padding: 10px 14px;
  border-radius: var(--r-input);
  font-size: 12px;
  cursor: pointer;
  background: var(--obsidian);
  border: 1px solid var(--smoke);
  color: var(--mist);
}
.toast.blocked {
  background: rgb(235 87 87 / 0.12);
  border-color: rgb(235 87 87 / 0.4);
  color: var(--red);
}

.sse-banner {
  position: fixed;
  top: 52px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 9999px;
  background: rgb(235 87 87 / 0.12);
  border: 1px solid rgb(235 87 87 / 0.4);
  color: var(--red);
  font-size: 12px;
  z-index: 40;
}

.empty {
  padding: 32px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.view-toggle {
  display: inline-flex;
  border: 1px solid var(--graphite);
  border-radius: var(--r-input);
  overflow: hidden;
}
.toggle-btn {
  border: none;
  background: transparent;
  color: var(--ash);
  font: inherit;
  font-size: 12px;
  font-weight: 510;
  padding: 5px 12px;
  cursor: pointer;
}
.toggle-btn:hover { color: var(--mist); }
.toggle-btn.active { background: var(--obsidian); color: var(--bone); }
</style>
