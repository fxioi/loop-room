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

## Delivery Protocol

For every feature request, work this cycle:

1. Analyze — restate the requirement; write numbered acceptance
   criteria (AC1, AC2...) before touching code.
2. Plan — map each criterion to concrete changes.
3. Implement — the full requirement. No stubs, placeholders, fake
   data, or "TODO: implement". No minimal versions relabeled as done.
4. Completeness check — re-read the original request; check off each
   AC with evidence (file, behavior, output). Explicitly list anything
   NOT delivered. Silently shrinking scope is failure.
5. Verify — run `bun run typecheck` and `bun run build` (plus relevant
   tests). Exit codes decide, never self-assessment.
6. Commit — only when every AC passes and all gates are green.

Anti-drift rules:

- Deliver exactly what was asked — no less, no more. No unrequested
  features, retries, telemetry, or abstractions.
- Never substitute an easier problem for the requested one.
- Missing information: state it, implement everything else; never
  fake the missing part.
- Same error three times: stop, report, ask — do not thrash.

## Verification

Run before considering any change done:

- `bun run typecheck`
- `bun run build` — when touching `packages/web` or shared contracts

## Commits

- English, imperative mood, concise subject line.
- Body explains what changed and why, not how.
