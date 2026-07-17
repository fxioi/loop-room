<script setup lang="ts">
import type { Project } from '@loop-room/shared'
import { shallowRef } from 'vue'
import { useProjectsStore } from '@/stores/projects'
import AppModal from './AppModal.vue'

const props = defineProps<{ project: Project | null }>()
const emit = defineEmits<{ close: [] }>()

const store = useProjectsStore()

const name = shallowRef(props.project?.name ?? '')
const path = shallowRef(props.project?.path ?? '')
const description = shallowRef(props.project?.description ?? '')
const submitting = shallowRef(false)
const error = shallowRef<string | null>(null)

async function submit(): Promise<void> {
  error.value = null
  const trimmed = {
    name: name.value.trim(),
    path: path.value.trim(),
    description: description.value.trim(),
  }
  if (!trimmed.name || !trimmed.path) {
    error.value = 'Name and path are required.'
    return
  }
  submitting.value = true
  try {
    if (props.project) {
      await store.update(props.project.id, {
        name: trimmed.name,
        path: trimmed.path,
        description: trimmed.description || null,
      })
    }
    else {
      await store.create({
        name: trimmed.name,
        path: trimmed.path,
        description: trimmed.description || undefined,
      })
    }
    emit('close')
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <AppModal :title="project ? 'Edit project' : 'New project'" @close="emit('close')">
    <form class="form" @submit.prevent="submit">
      <div>
        <label class="label" for="pf-name">Name</label>
        <input id="pf-name" v-model="name" class="input" placeholder="loop-room" autofocus />
      </div>
      <div>
        <label class="label" for="pf-path">Repository path</label>
        <input id="pf-path" v-model="path" class="input mono" placeholder="E:/Projects/loop-room" />
      </div>
      <div>
        <label class="label" for="pf-desc">Description <span class="muted">(optional)</span></label>
        <textarea id="pf-desc" v-model="description" class="input" placeholder="What is this project for?" />
      </div>
      <p v-if="error" class="form-error">{{ error }}</p>
      <div class="footer">
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Saving…' : project ? 'Save changes' : 'Create project' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 14px; }
.footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
</style>
