<script setup lang="ts">
import type { RunDetail } from '@loop-room/shared'
import { storeToRefs } from 'pinia'
import { computed, onMounted, shallowRef, watch } from 'vue'
import { api } from '@/api/client'
import { useCardsStore } from '@/stores/cards'
import AppModal from './AppModal.vue'
import LiveStream from './LiveStream.vue'

const props = defineProps<{ cardId: string }>()
const emit = defineEmits<{ close: []; edit: [cardId: string] }>()

const store = useCardsStore()
const { runTick } = storeToRefs(store)

/** Read the card live from the store so SSE updates flow straight in. */
const card = computed(() => store.cards.find((c) => c.id === props.cardId) ?? null)

const detail = shallowRef<RunDetail>({ run: null, iterations: [] })
const busy = shallowRef(false)
const error = shallowRef<string | null>(null)

async function refresh(): Promise<void> {
  error.value = null
  try {
    detail.value = await api.getRunDetail(props.cardId)
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

watch(runTick, () => void refresh())

onMounted(async () => {
  await refresh()
  // Seed the live backlog once when opening mid-run; SSE appends from here.
  // Replace, don't append — the board view may already hold a prefix (LR-M3).
  if (detail.value.run?.status === 'active') {
    const backlog = await api.getActivity(props.cardId).catch(() => ({ lines: [] }))
    if (backlog.lines.length > 0) store.setActivity(props.cardId, backlog.lines)
  }
})

// LR-M6: the card leaving the store (archived/moved elsewhere) closes us.
watch(card, (current) => {
  if (!current) emit('close')
})

const isActive = computed(() => detail.value.run?.status === 'active')
const runActive = computed(
  () => card.value?.status === 'running' || card.value?.status === 'verifying',
)

async function act(action: 'run' | 'abort' | 'complete' | 'requeue' | 'archive'): Promise<void> {
  busy.value = true
  error.value = null
  try {
    if (action === 'run') await api.startRun(props.cardId)
    if (action === 'abort') await api.abortRun(props.cardId)
    if (action === 'complete') await store.complete(props.cardId)
    if (action === 'requeue') {
      await api.moveCard(props.cardId, { status: 'ready', index: 0 })
      await store.fetchAll(card.value?.boardId ?? '', true)
    }
    if (action === 'archive') {
      const current = card.value
      if (current) await store.archive(current.id)
    }
    await refresh()
    if (action === 'complete' || action === 'requeue' || action === 'archive') emit('close')
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    busy.value = false
  }
}

function formatDuration(startedAt: string, endedAt: string | null): string {
  const ms = new Date(endedAt ?? Date.now()).getTime() - new Date(startedAt).getTime()
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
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
  <AppModal v-if="card" :title="card.title" wide @close="emit('close')">
    <!-- header: status + actions -->
    <div class="head">
      <span v-if="runActive" class="dot-pulse" />
      <span class="badge" :class="`b-${card.status === 'done' ? 'done' : card.status === 'blocked' ? 'blocked' : card.status === 'running' || card.status === 'verifying' ? 'running' : card.status === 'review' ? 'review' : 'ready'}`">
        <span class="dot" />
        {{ card.status }}
      </span>
      <span v-if="card.category" class="chip">{{ card.category }}</span>
      <span class="mono muted id-short">{{ card.id.slice(0, 8) }}</span>
      <span class="spacer" />
      <button
        v-if="card.status === 'ready'"
        class="btn btn-primary"
        :disabled="busy || card.doneCondition.length === 0"
        :title="card.doneCondition.length === 0 ? 'Set a done condition first' : 'Run the loop'"
        @click="act('run')"
      >
        Run
      </button>
      <button v-if="runActive" class="btn btn-danger" :disabled="busy" @click="act('abort')">
        Abort
      </button>
      <button v-if="card.status === 'review'" class="btn btn-primary" :disabled="busy" @click="act('complete')">
        Accept &amp; mark done
      </button>
      <button
        v-if="card.status === 'review' || card.status === 'blocked'"
        class="btn"
        :disabled="busy"
        @click="act('requeue')"
      >
        Requeue to ready
      </button>
      <button class="btn" @click="emit('edit', card.id)">Edit spec</button>
    </div>

    <div class="body">
      <!-- left rail: the loop spec -->
      <aside class="rail">
        <section>
          <div class="label">Goal</div>
          <p class="goal">{{ card.goal ?? card.title }}</p>
        </section>
        <section>
          <div class="label">Done condition · external verifier</div>
          <div class="codeblock">
            <template v-if="card.doneCondition.length > 0">
              <div v-for="cmd in card.doneCondition" :key="cmd">
                <span class="dim">$</span> {{ cmd }}
              </div>
            </template>
            <span v-else class="dim">none — this card cannot auto-run</span>
          </div>
        </section>
        <section>
          <div class="label">Budget &amp; circuit breakers</div>
          <div class="kv"><span class="k">iterations</span><span class="v">{{ card.maxIterations }}</span></div>
          <div class="kv"><span class="k">tokens</span><span class="v">{{ card.maxTokens.toLocaleString() }}</span></div>
          <div class="kv"><span class="k">wall clock</span><span class="v">{{ card.maxMinutes }}m</span></div>
          <div class="kv"><span class="k">same-error trip</span><span class="v">×3</span></div>
        </section>
        <section>
          <div class="label">Meta</div>
          <div class="kv"><span class="k">created</span><span class="v">{{ new Date(card.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }}</span></div>
          <div class="kv"><span class="k">updated</span><span class="v">{{ new Date(card.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }}</span></div>
        </section>
        <button class="btn btn-sm btn-danger archive" :disabled="busy" @click="act('archive')">
          Archive card
        </button>
      </aside>

      <!-- right: live stream (active only) + run history -->
      <div class="main-col">
        <section v-if="isActive" class="live">
          <div class="live-head">
            <span class="dot-pulse" />
            <span class="live-title">LIVE</span>
            <span class="mono muted">
              iter {{ detail.run?.iterations }}/{{ card.maxIterations }} ·
              {{ detail.run?.tokens.toLocaleString() }} tok
            </span>
          </div>
          <LiveStream :card-id="card.id" />
        </section>

        <section v-if="detail.run">
          <div class="label">Latest run</div>
          <div class="run-strip">
            <span class="badge" :class="`b-${detail.run.status === 'active' ? 'running' : detail.run.status === 'passed' ? 'done' : detail.run.status === 'blocked' || detail.run.status === 'error' ? 'blocked' : 'ready'}`">
              <span class="dot" />
              {{ STATUS_LABEL[detail.run.status] ?? detail.run.status }}
            </span>
            <span class="mono muted">{{ detail.run.iterations }}/{{ card.maxIterations }} iter</span>
            <span class="mono muted">{{ detail.run.tokens.toLocaleString() }} tok</span>
            <span class="mono muted">{{ formatDuration(detail.run.startedAt, detail.run.endedAt) }}</span>
            <span v-if="detail.run.branch" class="chip mono">{{ detail.run.branch }}</span>
          </div>
          <p v-if="detail.run.reason" class="reason">{{ detail.run.reason }}</p>
          <p v-if="detail.run.worktree" class="mono muted worktree">{{ detail.run.worktree }}</p>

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
        </section>

        <section v-else class="no-run">
          <p class="muted">No runs yet.</p>
          <p v-if="card.status === 'ready'" class="muted hint">
            Hit Run and the loop executes in an isolated worktree — the verifier
            decides when it is done, not the model.
          </p>
        </section>

        <p v-if="error" class="form-error">{{ error }}</p>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 20px 14px;
  border-bottom: 1px solid var(--graphite);
}
.head .spacer { flex: 1; }
.id-short { font-size: 11px; }

.body {
  display: grid;
  grid-template-columns: 300px 1fr;
  min-height: 420px;
}

.rail {
  padding: 16px 20px;
  border-right: 1px solid var(--graphite);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.label {
  font-size: 11px;
  color: var(--ash);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 6px;
}
.goal { margin: 0; font-size: 13px; color: var(--mist); line-height: 1.6; }
.codeblock {
  font-family: var(--font-mono);
  font-size: 12px;
  background: var(--void);
  border: 1px solid var(--graphite);
  border-radius: var(--r-input);
  padding: 8px 10px;
  color: var(--mist);
}
.codeblock .dim { color: var(--ash); }
.kv { display: flex; justify-content: space-between; font-size: 12px; padding: 2px 0; }
.kv .k { color: var(--ash); }
.kv .v { font-family: var(--font-mono); color: var(--mist); }
.archive { align-self: flex-start; margin-top: auto; }

.main-col {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.live-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.live-title { font-size: 12px; font-weight: 590; color: var(--lime); letter-spacing: 0.08em; }

.run-strip { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.reason {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--red);
  padding: 8px 10px;
  border-radius: var(--r-input);
  background: rgb(235 87 87 / 0.08);
  border: 1px solid rgb(235 87 87 / 0.3);
}
.worktree { margin: 6px 0 0; font-size: 11px; }

.iters { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.iter { border: 1px solid var(--graphite); border-radius: var(--r-input); padding: 10px 12px; }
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

.no-run { padding: 24px 0; }
.no-run .hint { font-size: 12px; max-width: 420px; line-height: 1.6; }
.b-ready { color: var(--mist); }
.b-review { color: #a5b0ff; border-color: rgb(99 102 241 / 0.4); background: rgb(99 102 241 / 0.1); }
</style>
