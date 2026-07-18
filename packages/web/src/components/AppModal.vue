<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="backdrop" @click.self="emit('close')">
      <div class="modal" :class="{ wide }" role="dialog" :aria-label="title">
        <header class="modal-head">
          <h2>{{ title }}</h2>
          <button class="close" aria-label="Close" @click="emit('close')">×</button>
        </header>
        <div class="modal-body">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.6);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 14vh;
  z-index: 50;
}

.modal {
  width: 440px;
  max-width: calc(100vw - 48px);
  background: var(--carbon);
  border: 1px solid var(--graphite);
  border-radius: var(--r-card);
}

.modal.wide {
  width: 1080px;
  max-height: calc(100vh - 96px);
  display: flex;
  flex-direction: column;
}

.modal.wide .modal-body {
  padding: 0;
  overflow-y: auto;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--graphite);
}

.close {
  border: none;
  background: transparent;
  color: var(--ash);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: var(--r-input);
}
.close:hover { color: var(--bone); background: var(--obsidian); }

.modal-body { padding: 16px; }
</style>
