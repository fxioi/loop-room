<script setup lang="ts">
import type { HealthStatus } from '@loop-room/shared'
import { onMounted, ref, shallowRef } from 'vue'

const health = ref<HealthStatus | null>(null)
const error = shallowRef<string | null>(null)

onMounted(async () => {
  try {
    const res = await fetch('/api/health')
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    health.value = (await res.json()) as HealthStatus
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
})
</script>

<template>
  <main class="home">
    <h1 class="home-title">Loop Room</h1>
    <p class="home-subtitle">The loop-engineering control room for vibe coding projects</p>
    <p v-if="error" class="status status-error">
      API connection failed: {{ error }}
    </p>
    <p v-else-if="health" class="status status-ok">
      API connected - {{ health.service }} - {{ health.status }}
    </p>
    <p v-else class="status">
      Connecting to API...
    </p>
  </main>
</template>

<style scoped>
.home {
  max-width: 40rem;
  margin: 4rem auto;
  padding: 0 1.5rem;
}

.home-title {
  margin: 0;
  font-size: 2rem;
}

.home-subtitle {
  margin: 0.5rem 0 2rem;
  opacity: 0.7;
}

.status {
  padding: 0.75rem 1rem;
  border-radius: 0.5rem;
}

.status-ok {
  color: #15803d;
  background: rgb(34 197 94 / 0.12);
}

.status-error {
  color: #b91c1c;
  background: rgb(239 68 68 / 0.12);
}
</style>
