<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useTopbarStore } from '@/stores/topbar'

const { crumbs } = storeToRefs(useTopbarStore())
</script>

<template>
  <header class="topbar">
    <div class="crumbs">
      <template v-for="(crumb, i) in crumbs" :key="i">
        <span v-if="i > 0" class="sep">/</span>
        <router-link
          v-if="crumb.to && i < crumbs.length - 1"
          :to="crumb.to"
          class="muted crumb-link"
        >
          {{ crumb.label }}
        </router-link>
        <span v-else class="here">{{ crumb.label }}</span>
      </template>
    </div>
    <div id="topbar-actions" class="actions" />
  </header>
</template>

<style scoped>
.crumb-link:hover { color: var(--mist); }
</style>
