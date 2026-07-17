<script setup lang="ts">
import type { Card } from '@loop-room/shared'
import { DEFAULT_CARD_BUDGET } from '@loop-room/shared'
import { shallowRef } from 'vue'
import { useCardsStore } from '@/stores/cards'
import AppModal from './AppModal.vue'

const props = defineProps<{ card: Card | null; boardId: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useCardsStore()

const title = shallowRef(props.card?.title ?? '')
const goal = shallowRef(props.card?.goal ?? '')
const category = shallowRef(props.card?.category ?? '')
const commands = shallowRef(props.card?.doneCondition.join('\n') ?? '')
const maxIterations = shallowRef(props.card?.maxIterations ?? DEFAULT_CARD_BUDGET.maxIterations)
const maxTokens = shallowRef(props.card?.maxTokens ?? DEFAULT_CARD_BUDGET.maxTokens)
const maxMinutes = shallowRef(props.card?.maxMinutes ?? DEFAULT_CARD_BUDGET.maxMinutes)
const submitting = shallowRef(false)
const archiving = shallowRef(false)
const error = shallowRef<string | null>(null)

async function submit(): Promise<void> {
  error.value = null
  if (!title.value.trim()) {
    error.value = 'Title is required.'
    return
  }
  const fields = {
    title: title.value.trim(),
    goal: goal.value.trim() || null,
    category: category.value.trim() || null,
    doneCondition: commands.value
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
    maxIterations: maxIterations.value,
    maxTokens: maxTokens.value,
    maxMinutes: maxMinutes.value,
  }
  submitting.value = true
  try {
    if (props.card) await store.update(props.card.id, fields)
    else await store.create(props.boardId, { ...fields, goal: fields.goal ?? undefined, category: fields.category ?? undefined })
    emit('close')
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    submitting.value = false
  }
}

async function archiveCard(): Promise<void> {
  if (!props.card) return
  archiving.value = true
  error.value = null
  try {
    await store.archive(props.card.id)
    emit('close')
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    archiving.value = false
  }
}
</script>

<template>
  <AppModal :title="card ? 'Edit card' : 'New card'" @close="emit('close')">
    <form class="form" @submit.prevent="submit">
      <div>
        <label class="label" for="cf-title">Title</label>
        <input id="cf-title" v-model="title" class="input" placeholder="omp RPC adapter" autofocus />
      </div>
      <div>
        <label class="label" for="cf-goal">Goal <span class="muted">(for the agent)</span></label>
        <textarea id="cf-goal" v-model="goal" class="input" placeholder="What does done look like?" />
      </div>
      <div class="row">
        <div>
          <label class="label" for="cf-category">Category</label>
          <input id="cf-category" v-model="category" class="input" placeholder="backend" />
        </div>
      </div>
      <div>
        <label class="label" for="cf-commands">
          Done condition <span class="muted">(one verifier command per line)</span>
        </label>
        <textarea
          id="cf-commands"
          v-model="commands"
          class="input mono"
          placeholder="bun test&#10;bun run typecheck"
        />
      </div>
      <div class="budget-row">
        <div>
          <label class="label" for="cf-iters">Max iters</label>
          <input id="cf-iters" v-model.number="maxIterations" type="number" min="1" max="50" class="input mono" />
        </div>
        <div>
          <label class="label" for="cf-tokens">Max tokens</label>
          <input id="cf-tokens" v-model.number="maxTokens" type="number" min="1000" class="input mono" />
        </div>
        <div>
          <label class="label" for="cf-minutes">Max minutes</label>
          <input id="cf-minutes" v-model.number="maxMinutes" type="number" min="1" max="600" class="input mono" />
        </div>
      </div>
      <p v-if="error" class="form-error">{{ error }}</p>
      <div class="footer">
        <button
          v-if="card"
          type="button"
          class="btn btn-danger"
          :disabled="archiving"
          @click="archiveCard"
        >
          {{ archiving ? 'Archiving…' : 'Archive' }}
        </button>
        <span class="spacer" />
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Saving…' : card ? 'Save changes' : 'Create card' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 14px; }
.budget-row { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
.footer { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.spacer { flex: 1; }
</style>
