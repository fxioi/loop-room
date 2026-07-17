<script setup lang="ts">
import type { Board } from '@loop-room/shared'
import { shallowRef } from 'vue'
import { useBoardsStore } from '@/stores/boards'
import AppModal from './AppModal.vue'

const props = defineProps<{ board: Board | null; projectId: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useBoardsStore()

const name = shallowRef(props.board?.name ?? '')
const description = shallowRef(props.board?.description ?? '')
const submitting = shallowRef(false)
const error = shallowRef<string | null>(null)

async function submit(): Promise<void> {
  error.value = null
  const trimmed = { name: name.value.trim(), description: description.value.trim() }
  if (!trimmed.name) {
    error.value = 'Name is required.'
    return
  }
  submitting.value = true
  try {
    if (props.board) {
      await store.update(props.board.id, {
        name: trimmed.name,
        description: trimmed.description || null,
      })
    }
    else {
      await store.create(props.projectId, {
        name: trimmed.name,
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
  <AppModal :title="board ? 'Edit board' : 'New board'" @close="emit('close')">
    <form class="form" @submit.prevent="submit">
      <div>
        <label class="label" for="bf-name">Name</label>
        <input id="bf-name" v-model="name" class="input" placeholder="P1 · MVP" autofocus />
      </div>
      <div>
        <label class="label" for="bf-desc">Description <span class="muted">(optional)</span></label>
        <textarea
          id="bf-desc"
          v-model="description"
          class="input"
          placeholder="What does this board deliver?"
        />
      </div>
      <p v-if="error" class="form-error">{{ error }}</p>
      <div class="footer">
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Saving…' : board ? 'Save changes' : 'Create board' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 14px; }
.footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
</style>
