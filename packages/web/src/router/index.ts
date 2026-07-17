import { createRouter, createWebHistory } from 'vue-router'
import ProjectsView from '@/views/ProjectsView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: '/', name: 'projects', component: ProjectsView, meta: { title: 'Projects' } }],
})
