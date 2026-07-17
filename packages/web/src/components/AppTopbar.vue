<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()
</script>

<template>
  <header class="topbar">
    <div class="crumbs">
      <span class="here">{{ route.meta.title }}</span>
    </div>
    <div id="topbar-actions" class="actions" />
  </header>
</template>
