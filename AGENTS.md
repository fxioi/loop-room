# AGENTS.md

Instructions for AI coding agents working in this repository.

## Language

- English only: source code, comments, docs, and commit messages.
- Rationale: CJK text breaks encoding in some Windows CLI tooling.

## Architecture

- Bun workspace monorepo. Do not introduce npm/pnpm/yarn artifacts.
- `packages/shared` — cross-package types and contracts. Anything imported by
  both server and web belongs here.
- `packages/server` — Hono API on the Bun runtime. API routes mount under
  `/api`. Prefer Bun APIs over Node-only ones.
- `packages/web` — Vue 3 SPA built with Vite.
- `scripts/` — repo-level Bun scripts (dev orchestration, tooling).

## Code Conventions

- TypeScript strict mode; `verbatimModuleSyntax` is on — use `import type`
  for type-only imports.
- Vue: Composition API with `<script setup lang="ts">` only. No Options API.
- Keep components focused; extract shared logic into composables.
- Keep Hono handlers thin; feature logic lives in modules, not route files.
- No stubs, placeholders, or dead scaffolding as delivered work.

## Verification

Run before considering any change done:

- `bun run typecheck`
- `bun run build` — when touching `packages/web` or shared contracts

## Commits

- English, imperative mood, concise subject line.
- Body explains what changed and why, not how.
