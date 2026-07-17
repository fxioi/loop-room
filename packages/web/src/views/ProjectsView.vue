<script setup lang="ts">
import type { Project } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { computed, onMounted, shallowRef } from 'vue'
import AppModal from '@/components/AppModal.vue'
import ProjectFormModal from '@/components/ProjectFormModal.vue'
import { useProjectsStore } from '@/stores/projects'

const store = useProjectsStore()
const { projects, loading, error } = storeToRefs(store)

const query = shallowRef('')
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return projects.value
  return projects.value.filter(
    (p) => p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q),
  )
})

const formTarget = shallowRef<Project | 'create' | null>(null)
const deleteTarget = shallowRef<Project | null>(null)
const deleting = shallowRef(false)
const deleteError = shallowRef<string | null>(null)

onMounted(() => {
  void store.fetchAll()
})

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

async function confirmDelete(): Promise<void> {
  if (!deleteTarget.value) return
  deleting.value = true
  deleteError.value = null
  try {
    await store.remove(deleteTarget.value.id)
    deleteTarget.value = null
  }
  catch (e) {
    deleteError.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    deleting.value = false
  }
}
</script>

<template>
  <Teleport to="#topbar-actions">
    <span class="search">
      <input v-model="query" placeholder="Search projects…" aria-label="Search projects" />
      <kbd>⌘K</kbd>
    </span>
    <button class="btn btn-primary" @click="formTarget = 'create'">New project</button>
  </Teleport>

  <p v-if="loading" class="muted">Loading projects…</p>

  <div v-else-if="error" class="panel empty">
    <p class="muted">Failed to load projects: {{ error }}</p>
    <button class="btn" @click="store.fetchAll(true)">Retry</button>
  </div>

  <div v-else-if="filtered.length === 0 && query" class="panel empty">
    <p class="muted">No projects match “{{ query }}”.</p>
  </div>

  <div v-else-if="projects.length === 0" class="panel empty">
    <p class="muted">No projects yet. Create the first one to start tracking a codebase.</p>
    <button class="btn btn-primary" @click="formTarget = 'create'">New project</button>
  </div>

  <div v-else class="grid">
    <article v-for="p in filtered" :key="p.id" class="project panel">
      <div class="head">
        <div class="name">{{ p.name }}</div>
        <div class="path mono">{{ p.path }}</div>
      </div>
      <p v-if="p.description" class="desc">{{ p.description }}</p>
      <div class="foot">
        <span class="date">Created {{ formatDate(p.createdAt) }}</span>
        <span class="ops">
          <button class="btn btn-sm" @click="formTarget = p">Edit</button>
          <button class="btn btn-sm btn-danger" @click="deleteTarget = p">Delete</button>
        </span>
      </div>
    </article>
  </div>

  <ProjectFormModal
    v-if="formTarget !== null"
    :project="formTarget === 'create' ? null : formTarget"
    @close="formTarget = null"
  />

  <AppModal v-if="deleteTarget" title="Delete project" @close="deleteTarget = null">
    <div class="confirm">
      <p>
        Delete <strong>{{ deleteTarget.name }}</strong>? This cannot be undone.
      </p>
      <p v-if="deleteError" class="form-error">{{ deleteError }}</p>
      <div class="confirm-footer">
        <button class="btn" @click="deleteTarget = null">Cancel</button>
        <button class="btn btn-danger" :disabled="deleting" @click="confirmDelete">
          {{ deleting ? 'Deleting…' : 'Delete' }}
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

.project {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.project:hover { border-color: var(--smoke); }

.head .name { font-weight: 510; color: var(--bone); font-size: 14px; }
.head .path { font-size: 11px; color: var(--ash); margin-top: 2px; }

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
</style>
