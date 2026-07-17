<script setup lang="ts">
const items = [{ to: '/', label: 'Projects' }]
</script>

<template>
  <aside class="sidebar">
    <div class="brand">
      <span class="brand-dot" />
      LOOP ROOM
    </div>
    <router-link
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="nav-item"
      active-class="active"
    >
      {{ item.label }}
    </router-link>
    <div class="spacer" />
    <span class="nav-item mono" style="font-size: 11px;">v0.1</span>
  </aside>
</template>
