# Loop Room

A local-first project management app for vibe coding projects. Boards track
per-stage development plans; each card is an executable loop spec (goal, done
condition, verifier, budget) that AI coding agents pull and execute under the
loop engineering paradigm.

## Tech Stack

- **Runtime & package manager**: Bun (workspaces)
- **Server**: Hono on Bun, port 3000
- **Web**: Vue 3 (`<script setup>` + TypeScript) + Vite 8 + Vue Router + Pinia, port 5173
- **Shared**: `@loop-room/shared` — API contract types used by both sides

## Layout

```
packages/
  shared/   API contract types (single source of truth)
  server/   Hono API; serves the built web bundle in production
  web/      Vue SPA; dev server proxies /api to the Hono server
scripts/
  dev.ts    Starts server + web together, kills one when the other exits
```

## Commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start server (:3000) and web (:5173) for development |
| `bun run build` | Build the web bundle to `packages/web/dist` |
| `bun run start` | Production mode: Hono serves API + built SPA on :3000 |
| `bun run typecheck` | Type-check root scripts and all packages |

## Notes

- TypeScript is pinned to `^6`: vue-tsc 3.x requires the JS-based compiler and
  breaks on the native TypeScript 7 (`tsgo`) package layout.
- English-only repository: code, comments, docs, and commit messages. See
  AGENTS.md for the full convention list.
