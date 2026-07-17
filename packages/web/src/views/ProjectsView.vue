<script setup lang="ts">
import type { Project } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { computed, onMounted, shallowRef } from 'vue'
import AppModal from '@/components/AppModal.vue'
import ProjectFormModal from '@/components/ProjectFormModal.vue'
import { useProjectsStore } from '@/stores/projects'
import { useTopbarStore } from '@/stores/topbar'

const store = useProjectsStore()
const { projects, loading, error, viewingArchived } = storeToRefs(store)
const topbar = useTopbarStore()

const query = shallowRef('')
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return projects.value
  return projects.value.filter(
    (p) => p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q),
  )
})

const formTarget = shallowRef<Project | 'create' | null>(null)
const archiveTarget = shallowRef<Project | null>(null)
const archiving = shallowRef(false)
const archiveError = shallowRef<string | null>(null)

onMounted(() => {
  topbar.setCrumbs([{ label: 'Projects' }])
  void store.fetchAll()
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
    <span class="view-toggle" role="tablist">
      <button
        class="toggle-btn"
        :class="{ active: !viewingArchived }"
        @click="store.setViewingArchived(false)"
      >
        Active
      </button>
      <button
        class="toggle-btn"
        :class="{ active: viewingArchived }"
        @click="store.setViewingArchived(true)"
      >
        Archived
      </button>
    </span>
    <span class="search">
      <input v-model="query" placeholder="Search projects…" aria-label="Search projects" />
      <kbd>⌘K</kbd>
    </span>
    <button v-if="!viewingArchived" class="btn btn-primary" @click="formTarget = 'create'">
      New project
    </button>
  </Teleport>

  <p v-if="loading" class="muted">Loading projects…</p>

  <div v-else-if="error" class="panel empty">
    <p class="muted">Failed to load projects: {{ error }}</p>
    <button class="btn" @click="store.fetchAll(true)">Retry</button>
  </div>

  <div v-else-if="filtered.length === 0 && query" class="panel empty">
    <p class="muted">No projects match “{{ query }}”.</p>
  </div>

  <div v-else-if="projects.length === 0 && viewingArchived" class="panel empty">
    <p class="muted">No archived projects.</p>
  </div>

  <div v-else-if="projects.length === 0" class="panel empty">
    <p class="muted">No projects yet. Create the first one to start tracking a codebase.</p>
    <button class="btn btn-primary" @click="formTarget = 'create'">New project</button>
  </div>

  <div v-else class="grid">
    <article v-for="p in filtered" :key="p.id" class="project panel" :class="{ archived: viewingArchived }">
      <router-link v-if="!viewingArchived" class="head head-link" :to="`/projects/${p.id}`">
        <div class="name">{{ p.name }}</div>
        <div class="path mono">{{ p.path }}</div>
      </router-link>
      <div v-else class="head">
        <div class="name">{{ p.name }}</div>
        <div class="path mono">{{ p.path }}</div>
      </div>
      <p v-if="p.description" class="desc">{{ p.description }}</p>
      <div class="foot">
        <span class="date">
          {{ viewingArchived && p.archivedAt ? `Archived ${formatDate(p.archivedAt)}` : `Created ${formatDate(p.createdAt)}` }}
        </span>
        <span class="ops">
          <template v-if="viewingArchived">
            <button class="btn btn-sm" @click="store.unarchive(p.id)">Unarchive</button>
          </template>
          <template v-else>
            <button class="btn btn-sm" @click="formTarget = p">Edit</button>
            <button class="btn btn-sm" @click="archiveTarget = p">Archive</button>
          </template>
        </span>
      </div>
    </article>
  </div>

  <ProjectFormModal
    v-if="formTarget !== null"
    :project="formTarget === 'create' ? null : formTarget"
    @close="formTarget = null"
  />

  <AppModal v-if="archiveTarget" title="Archive project" @close="archiveTarget = null">
    <div class="confirm">
      <p>
        Archive <strong>{{ archiveTarget.name }}</strong>? It leaves the active list
        and can be restored anytime.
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

.project {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.project:hover { border-color: var(--smoke); }
.project.archived { opacity: 0.72; }

.head .name { font-weight: 510; color: var(--bone); font-size: 14px; }
.head-link { display: block; border-radius: var(--r-input); }
.head-link:hover .name { color: var(--lime); }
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
