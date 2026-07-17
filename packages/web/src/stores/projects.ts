import type { CreateProjectInput, Project, UpdateProjectInput } from '@loop-room/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/api/client'

export const useProjectsStore = defineStore('projects', () => {
  const projects = ref<Project[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const viewingArchived = ref(false)
  let loaded = false

  async function fetchAll(force = false): Promise<void> {
    if (loaded && !force) return
    loading.value = true
    error.value = null
    try {
      projects.value = await api.listProjects(viewingArchived.value)
      loaded = true
    }
    catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
    finally {
      loading.value = false
    }
  }

  async function setViewingArchived(archived: boolean): Promise<void> {
    if (viewingArchived.value === archived) return
    viewingArchived.value = archived
    await fetchAll(true)
  }

  async function create(input: CreateProjectInput): Promise<Project> {
    const project = await api.createProject(input)
    if (!viewingArchived.value) projects.value = [project, ...projects.value]
    return project
  }

  async function update(id: string, input: UpdateProjectInput): Promise<Project> {
    const project = await api.updateProject(id, input)
    projects.value = projects.value.map((p) => (p.id === id ? project : p))
    return project
  }

  async function archive(id: string): Promise<void> {
    await api.archiveProject(id)
    projects.value = projects.value.filter((p) => p.id !== id)
  }

  async function unarchive(id: string): Promise<void> {
    await api.unarchiveProject(id)
    projects.value = projects.value.filter((p) => p.id !== id)
  }

  return {
    projects,
    loading,
    error,
    viewingArchived,
    fetchAll,
    setViewingArchived,
    create,
    update,
    archive,
    unarchive,
  }
})
