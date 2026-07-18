<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import { useCardsStore } from '@/stores/cards'

const props = defineProps<{ cardId: string }>()
const store = useCardsStore()

const lines = computed(() => store.activityByCard[props.cardId] ?? [])
const container = useTemplateRef<HTMLElement>('stream')

watch(
  lines,
  () => {
    const el = container.value
    if (!el) return
    // Auto-scroll only when the user is already pinned to the bottom.
    const pinned = el.scrollTop + el.clientHeight >= el.scrollHeight - 40
    if (pinned) {
      void nextTick(() => {
        el.scrollTop = el.scrollHeight
      })
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <div ref="stream" class="stream">
    <div v-for="(line, i) in lines" :key="i" class="line" :class="line.kind">
      <span class="ts">{{ line.ts }}</span>
      <span class="text">{{ line.text }}</span>
    </div>
    <p v-if="lines.length === 0" class="muted empty">Waiting for agent output…</p>
  </div>
</template>

<style scoped>
.stream {
  height: 260px;
  overflow-y: auto;
  background: var(--void);
  border: 1px solid var(--graphite);
  border-radius: var(--r-input);
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.7;
  letter-spacing: -0.013em;
}

.line { display: flex; gap: 10px; }
.ts { color: var(--ash); flex-shrink: 0; user-select: none; }
.text { white-space: pre-wrap; word-break: break-word; }

.line.tool .text { color: var(--teal); }
.line.text .text { color: var(--mist); }
.line.think .text { color: var(--ash); font-style: italic; }
.line.sys .text { color: var(--fog); }
.line.error .text { color: var(--red); }

.empty { margin: 4px 2px; font-size: 11px; }
</style>
