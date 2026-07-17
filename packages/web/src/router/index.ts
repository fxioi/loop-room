import { createRouter, createWebHistory } from 'vue-router'
import BoardsView from '@/views/BoardsView.vue'
import ProjectsView from '@/views/ProjectsView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'projects', component: ProjectsView },
    { path: '/projects/:projectId', name: 'boards', component: BoardsView },
  ],
})
