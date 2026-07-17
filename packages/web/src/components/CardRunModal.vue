<script setup lang="ts">
import type { Card, RunDetail } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { onMounted, shallowRef, watch } from 'vue'
import { api } from '@/api/client'
import { useCardsStore } from '@/stores/cards'
import AppModal from './AppModal.vue'

const props = defineProps<{ card: Card }>()
const emit = defineEmits<{ close: [] }>()

const store = useCardsStore()
const { runTick } = storeToRefs(store)

const detail = shallowRef<RunDetail>({ run: null, iterations: [] })
const busy = shallowRef(false)
const error = shallowRef<string | null>(null)

async function refresh(): Promise<void> {
  try {
    detail.value = await api.getRunDetail(props.card.id)
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

watch(runTick, () => void refresh())
onMounted(() => void refresh())

async function act(action: 'abort' | 'complete' | 'requeue'): Promise<void> {
  busy.value = true
  error.value = null
  try {
    if (action === 'abort') await api.abortRun(props.card.id)
    if (action === 'complete') await store.complete(props.card.id)
    if (action === 'requeue') {
      await api.moveCard(props.card.id, { status: 'ready', index: 0 })
      await store.fetchAll(props.card.boardId, true)
    }
    await refresh()
    if (action !== 'abort') emit('close')
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    busy.value = false
  }
}

const STATUS_LABEL: Record<string, string> = {
  active: 'running',
  passed: 'passed',
  blocked: 'blocked',
  aborted: 'aborted',
  error: 'error',
}
</script>

<template>
  <AppModal :title="card.title" @close="emit('close')">
    <div class="run">
      <div class="run-head">
        <template v-if="detail.run">
          <span class="badge" :class="`b-${detail.run.status === 'active' ? 'running' : detail.run.status === 'passed' ? 'done' : detail.run.status === 'blocked' || detail.run.status === 'error' ? 'blocked' : 'ready'}`">
            <span class="dot" />
            {{ STATUS_LABEL[detail.run.status] ?? detail.run.status }}
          </span>
          <span class="mono muted">iter {{ detail.run.iterations }}/{{ card.maxIterations }}</span>
          <span class="mono muted">{{ detail.run.tokens.toLocaleString() }} tok</span>
          <span v-if="detail.run.branch" class="chip mono">{{ detail.run.branch }}</span>
        </template>
        <span v-else class="muted">No runs yet.</span>
      </div>
      <p v-if="detail.run?.worktree" class="mono muted worktree">{{ detail.run.worktree }}</p>
      <p v-if="detail.run?.reason" class="reason">{{ detail.run.reason }}</p>

      <div v-if="detail.iterations.length > 0" class="iters">
        <div v-for="it in detail.iterations" :key="it.id" class="iter">
          <div class="iter-head">
            <span class="mono muted">iter {{ String(it.n).padStart(2, '0') }}</span>
            <span v-if="it.exitCode === null" class="badge b-running"><span class="dot" />in progress</span>
            <span v-else-if="it.exitCode === 0" class="badge b-done"><span class="dot" />verify pass</span>
            <span v-else class="badge b-blocked"><span class="dot" />verify fail</span>
            <span v-if="it.tokens !== null" class="mono muted">{{ it.tokens.toLocaleString() }} tok</span>
          </div>
          <pre v-if="it.verifierOutput" class="log">{{ it.verifierOutput }}</pre>
          <details v-if="it.agentOutput" class="agent">
            <summary>agent output</summary>
            <pre class="log">{{ it.agentOutput }}</pre>
          </details>
        </div>
      </div>

      <p v-if="error" class="form-error">{{ error }}</p>

      <div class="footer">
        <button
          v-if="detail.run?.status === 'active'"
          class="btn btn-danger"
          :disabled="busy"
          @click="act('abort')"
        >
          Abort run
        </button>
        <button
          v-if="card.status === 'review'"
          class="btn btn-primary"
          :disabled="busy"
          @click="act('complete')"
        >
          Accept &amp; mark done
        </button>
        <button
          v-if="card.status === 'blocked'"
          class="btn"
          :disabled="busy"
          @click="act('requeue')"
        >
          Requeue to ready
        </button>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.run { display: flex; flex-direction: column; gap: 12px; }
.run-head { display: flex; align-items: center; gap: 8px; }
.reason {
  margin: 0;
  font-size: 12px;
  color: var(--red);
  padding: 8px 10px;
  border-radius: var(--r-input);
  background: rgb(235 87 87 / 0.08);
  border: 1px solid rgb(235 87 87 / 0.3);
}
.iters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 320px;
  overflow-y: auto;
}
.iter {
  border: 1px solid var(--graphite);
  border-radius: var(--r-input);
  padding: 10px 12px;
}
.iter-head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.iter-head .mono { font-size: 11px; }
.iter-head .badge + .mono { margin-left: auto; }
.log {
  margin: 8px 0 0;
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.6;
  color: var(--fog);
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 140px;
  overflow-y: auto;
}
.agent summary {
  margin-top: 8px;
  font-size: 11px;
  color: var(--ash);
  cursor: pointer;
  user-select: none;
}
.footer { display: flex; justify-content: flex-end; gap: 8px; }
.b-ready { color: var(--mist); }
.worktree { margin: 0; font-size: 11px; }
</style>
