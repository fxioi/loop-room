# Issue Register

Code audit of 2026-07-17 (three parallel reviewers + manual verification).
Severity: **C** critical, **H** high, **M** medium, **L** low.
Status: `[ ]` open · `[x]` fixed · `[~]` deferred/wontfix.

## Critical

- [x] **LR-C1** Fresh databases never get `boards.auto_dispatch`: its guarded
  ALTER runs before `CREATE TABLE boards`, so the column check always passes
  empty on new installs and the table is created without the column.
  `packages/server/src/db.ts`. Fix: run the migration after the CREATE.
  Verified on a fresh data dir (`LOOP_ROOM_DATA_DIR`): column present,
  PATCH autoDispatch 200.

## High

- [x] **LR-H1** `RpcSession.waitReady()` has no timeout: an omp that starts
  but never prints the ready frame hangs the run forever, before the watchdog
  or any budget exists, leaving the card stuck in running and abort useless.
  `packages/server/src/runner/rpc.ts`. Fix: race ready against a 30s timeout
  (`LOOP_READY_TIMEOUT_MS` override), reject on early exit, kill on failure.
  Verified with `OMP_BIN=cmd`: run errors in 3s, card back to ready.
- [x] **LR-H2** Abort is ignored during the verify phase: the loop awaits the
  verifier without an abort check, so a passing verify after a user abort
  settles `passed` and moves the card to review anyway.
  `packages/server/src/runner/engine.ts`. Fix: abort checkpoint after verify,
  and abortRun no longer awaits the RPC abort response (that await could
  deadlock the kill path — found and fixed during verification). Verified
  with a slow verifier: abort during verify settles aborted/ready.
- [x] **LR-H3** Entities can be archived with active runs: the card vanishes
  from its board while the run keeps mutating its status (breaking the
  archived-is-read-only contract), and a pass strands it in review where
  complete 404s. Same hole for boards/projects with active descendant runs.
  Fix: 409 on archive with active runs (all three levels) + archived guard
  in setCardStatus. Verified: 409 x3 mid-run, 200 after settle.
- [x] **LR-H4** Abort is undone by the dispatcher: on auto-dispatch boards,
  settling `aborted` back to ready makes maybeDispatch immediately restart
  the same card. Fix: dispatcher skips cards whose latest run aborted/errored
  until a human requeues (updated_at newer than the run's end). Verified:
  no restart after abort; manual requeue dispatches again.
- [x] **LR-H5** Error path hot-loops: an engine error requeues the card to
  ready and the dispatcher retries instantly, forever. Same fix as LR-H4.
- [x] **LR-H7** (found during the LR-H4 fix) prepareWorktree could not
  recycle a previous run's worktree because runs lock them against gc:
  `worktree remove --force` fails on locked trees. Fix: unlock first,
  treat remove failure as fatal. Verified by a successful rerun.
- [ ] **LR-H6** startRun TOCTOU: two concurrent starts for the same card can
  both pass the active check before either registers, and the second
  prepareWorktree destroys the first run's worktree.
  Fix: register the run in the active map before the awaits.

## Medium

- [x] **LR-M1** SSE resilience: no resync on reconnect, no disconnect banner,
  stale `loadedKey` served on revisit, EventSource leaks when the view
  unmounts during async mount. `stores/cards.ts`, `BoardDetailView.vue`.
  Fix: onopen forced refetch + onerror banner, invalidateBoard on unmount,
  disposed guards around async mount.
- [x] **LR-M2** `upsertCard` ignores `archivedAt`: cards archived elsewhere
  stay as actionable ghosts in the active column. `stores/cards.ts`.
  Fix: upsert drops cards that do not belong to the current view, and
  re-sorts on status/position change.
- [x] **LR-M3** Live stream duplication: SSE-streamed prefix plus the backlog
  seed shows every line twice. Fix: seed replaces instead of appending.
- [ ] **LR-M4** Same-failure breaker is fragile: the signature includes raw
  output tails, so volatile content (timings, durations) defeats the ×3 trip.
  Fix: normalize digits in the signature. `runner/verifier.ts`.
- [ ] **LR-M5** `contextUsage.percent` scale is unverified; the 0.8 context
  hygiene threshold may fire early or never. Fix: compute usage as
  tokens/contextWindow instead. `runner/engine.ts`, `runner/rpc.ts`.
- [x] **LR-M6** CardDetailModal vanishes without emitting close when its card
  leaves the store mid-view; parent target stays mounted and refetching.
  Fix: watch the card and emit close when it becomes null.
- [x] **LR-M7** ESC closes both stacked modals instead of the topmost.
  `components/AppModal.vue`. Fix: module-level modal stack registry.
- [x] **LR-M8** Runner-owned cards are draggable into silent 409s; drop has
  no error surface. Fix: draggable limited to backlog/ready, drop errors
  surface as a toast.
- [ ] **LR-M8** Runner-owned cards are draggable into silent 409s; drop has
  no error surface. `views/BoardDetailView.vue`.
- [x] **LR-M9** `activityByCard` grows unbounded: keys are never pruned after
  runs settle or views unmount. Fix: prune on settle and on unmount.

## Low

- [ ] **LR-L1** flushTimer leaks when `RpcSession.start` throws before the
  inner try. `runner/engine.ts`.
- [ ] **LR-L2** Verifier timeouts are not labeled in the digest log.
  `runner/verifier.ts`, `runner/shell.ts`.
- [ ] **LR-L3** `/run` returns 409 (should be 404) for unknown cards.
  `runs/routes.ts`.
- [ ] **LR-L4** Move broadcasts only the moved card; sibling positions go
  stale in other clients. Mitigation: client re-sorts on upsert.
- [ ] **LR-L5** Archived entities and their children stay writable
  (PATCH on archived, create under archived parent).
- [ ] **LR-L6** Boot reconciliation requeues cards but never re-triggers
  auto-dispatch. `runner/engine.ts`.
- [ ] **LR-L7** CardDetailModal keeps a stale error banner after a later
  successful refresh.
- [ ] **LR-L8** Views capture route params once; board/project switches via
  param change keep stale data. Fix: key router-view by fullPath.
- [~] **LR-L9** Duplicate positions in runner-owned columns (cosmetic only;
  ordering there is undefined by design).
