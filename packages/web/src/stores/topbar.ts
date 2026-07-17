import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Crumb {
  label: string
  to?: string
}

/** Breadcrumb state rendered by AppTopbar; each view sets it on mount. */
export const useTopbarStore = defineStore('topbar', () => {
  const crumbs = ref<Crumb[]>([{ label: 'Loop Room' }])

  function setCrumbs(next: Crumb[]): void {
    crumbs.value = next
  }

  return { crumbs, setCrumbs }
})
