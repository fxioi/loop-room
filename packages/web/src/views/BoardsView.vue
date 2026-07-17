<script setup lang="ts">
import type { Board } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppModal from '@/components/AppModal.vue'
import BoardFormModal from '@/components/BoardFormModal.vue'
import { useBoardsStore } from '@/stores/boards'
import { useTopbarStore } from '@/stores/topbar'

const route = useRoute()
const projectId = route.params.projectId as string

const store = useBoardsStore()
const { boards, loading, error, viewingArchived, currentProject, projectError } =
  storeToRefs(store)
const topbar = useTopbarStore()

const query = shallowRef('')
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return boards.value
  return boards.value.filter(
    (b) =>
      b.name.toLowerCase().includes(q) ||
      (b.description ?? '').toLowerCase().includes(q),
  )
})

const formTarget = shallowRef<Board | 'create' | null>(null)
const archiveTarget = shallowRef<Board | null>(null)
const archiving = shallowRef(false)
const archiveError = shallowRef<string | null>(null)

watch(
  currentProject,
  (project) => {
    topbar.setCrumbs([
      { label: 'Projects', to: '/' },
      { label: project?.name ?? 'Unknown project' },
    ])
  },
  { immediate: true },
)

onMounted(() => {
  void store.loadProject(projectId)
  void store.fetchAll(projectId)
})

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

async function confirmArchive(): Promise<void> {
  if (!archiveTarget.value) return
  archiving.value = true
  archiveError.value = null
  try {
    await store.archive(archiveTarget.value.id)
    archiveTarget.value = null
  }
  catch (e) {
    archiveError.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    archiving.value = false
  }
}
</script>

<template>
  <Teleport to="#topbar-actions">
    <template v-if="!projectError">
      <span class="view-toggle" role="tablist">
        <button
          class="toggle-btn"
          :class="{ active: !viewingArchived }"
          @click="store.setViewingArchived(projectId, false)"
        >
          Active
        </button>
        <button
          class="toggle-btn"
          :class="{ active: viewingArchived }"
          @click="store.setViewingArchived(projectId, true)"
        >
          Archived
        </button>
      </span>
      <span class="search">
        <input v-model="query" placeholder="Search boards…" aria-label="Search boards" />
        <kbd>⌘K</kbd>
      </span>
      <button v-if="!viewingArchived" class="btn btn-primary" @click="formTarget = 'create'">
        New board
      </button>
    </template>
  </Teleport>

  <div v-if="projectError" class="panel empty">
    <h2>Project not found</h2>
    <p class="muted">This project does not exist or was removed.</p>
    <router-link to="/" class="btn">Back to projects</router-link>
  </div>

  <p v-else-if="loading" class="muted">Loading boards…</p>

  <div v-else-if="error" class="panel empty">
    <p class="muted">Failed to load boards: {{ error }}</p>
    <button class="btn" @click="store.fetchAll(projectId, true)">Retry</button>
  </div>

  <div v-else-if="filtered.length === 0 && query" class="panel empty">
    <p class="muted">No boards match “{{ query }}”.</p>
  </div>

  <div v-else-if="boards.length === 0 && viewingArchived" class="panel empty">
    <p class="muted">No archived boards.</p>
  </div>

  <div v-else-if="boards.length === 0" class="panel empty">
    <p class="muted">
      No boards yet. Boards group cards by plan or stage — create the first one.
    </p>
    <button class="btn btn-primary" @click="formTarget = 'create'">New board</button>
  </div>

  <div v-else class="grid">
    <article
      v-for="b in filtered"
      :key="b.id"
      class="board panel"
      :class="{ archived: viewingArchived }"
    >
      <div class="head">
        <router-link v-if="!viewingArchived" class="name name-link" :to="`/boards/${b.id}`">
          {{ b.name }}
        </router-link>
        <div v-else class="name">{{ b.name }}</div>
      </div>
      <p v-if="b.description" class="desc">{{ b.description }}</p>
      <div class="foot">
        <span class="date">
          {{ viewingArchived && b.archivedAt ? `Archived ${formatDate(b.archivedAt)}` : `Created ${formatDate(b.createdAt)}` }}
        </span>
        <span class="ops">
          <template v-if="viewingArchived">
            <button class="btn btn-sm" @click="store.unarchive(b.id)">Unarchive</button>
          </template>
          <template v-else>
            <button class="btn btn-sm" @click="formTarget = b">Edit</button>
            <button class="btn btn-sm" @click="archiveTarget = b">Archive</button>
          </template>
        </span>
      </div>
    </article>
  </div>

  <BoardFormModal
    v-if="formTarget !== null"
    :board="formTarget === 'create' ? null : formTarget"
    :project-id="projectId"
    @close="formTarget = null"
  />

  <AppModal v-if="archiveTarget" title="Archive board" @close="archiveTarget = null">
    <div class="confirm">
      <p>
        Archive <strong>{{ archiveTarget.name }}</strong>? Its cards stay intact and it
        can be restored anytime.
      </p>
      <p v-if="archiveError" class="form-error">{{ archiveError }}</p>
      <div class="confirm-footer">
        <button class="btn" @click="archiveTarget = null">Cancel</button>
        <button class="btn btn-primary" :disabled="archiving" @click="confirmArchive">
          {{ archiving ? 'Archiving…' : 'Archive' }}
        </button>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}

.board {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.board:hover { border-color: var(--smoke); }
.board.archived { opacity: 0.72; }

.head .name { font-weight: 510; color: var(--bone); font-size: 14px; }
.name-link:hover { color: var(--lime); }

.desc {
  margin: 0;
  font-size: 12px;
  color: var(--fog);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--graphite);
  padding-top: 10px;
}
.date { font-size: 11px; color: var(--ash); }
.ops { display: flex; gap: 6px; }

.empty {
  padding: 32px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.confirm p { margin: 0 0 12px; }
.confirm-footer { display: flex; justify-content: flex-end; gap: 8px; }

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
