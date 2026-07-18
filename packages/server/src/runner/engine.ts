import type {
  ActivityLine,
  BoardEvent,
  Card,
  CardStatus,
  Iteration,
  Project,
  Run,
  RunOutcome,
} from '@loop-room/shared'
import * as boards from '../boards/store'
import * as cards from '../cards/store'
import { db } from '../db'
import * as projects from '../projects/store'
import { ActivityBuffer } from './activity'
import { buildPrompt } from './prompt'
import { RpcSession } from './rpc'
import { gitClean } from './shell'
import { verify } from './verifier'
import { prepareWorktree } from './worktree'

/* ---------- run / iteration persistence ---------- */

interface RunRow {
  id: string
  card_id: string
  board_id: string
  pid: number | null
  status: string
  reason: string | null
  iterations: number
  tokens: number
  worktree: string | null
  branch: string | null
  started_at: string
  ended_at: string | null
}

interface IterationRow {
  id: string
  run_id: string
  n: number
  prompt: string
  agent_output: string | null
  exit_code: number | null
  verifier_output: string | null
  tokens: number | null
  created_at: string
  ended_at: string | null
}

const toRun = (row: RunRow): Run => ({
  id: row.id,
  cardId: row.card_id,
  boardId: row.board_id,
  pid: row.pid,
  status: row.status as RunOutcome,
  reason: row.reason,
  iterations: row.iterations,
  tokens: row.tokens,
  worktree: row.worktree,
  branch: row.branch,
  startedAt: row.started_at,
  endedAt: row.ended_at,
})

const toIteration = (row: IterationRow): Iteration => ({
  id: row.id,
  runId: row.run_id,
  n: row.n,
  prompt: row.prompt,
  agentOutput: row.agent_output,
  exitCode: row.exit_code,
  verifierOutput: row.verifier_output,
  tokens: row.tokens,
  createdAt: row.created_at,
  endedAt: row.ended_at,
})

/* ---------- board event bus (SSE) ---------- */

type Listener = (event: BoardEvent) => void
const listeners = new Map<string, Set<Listener>>()

export function subscribe(boardId: string, listener: Listener): () => void {
  let set = listeners.get(boardId)
  if (!set) {
    set = new Set()
    listeners.set(boardId, set)
  }
  set.add(listener)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(boardId)
  }
}

function broadcast(boardId: string, event: BoardEvent): void {
  for (const listener of listeners.get(boardId) ?? []) listener(event)
}

function broadcastCard(cardId: string): void {
  const card = cards.getCard(cardId)
  if (card) broadcast(card.boardId, { type: 'card', card })
}

/** Routes call this after any card mutation so SSE clients stay in sync. */
export function notifyCard(cardId: string): void {
  broadcastCard(cardId)
}

/* ---------- active run registry ---------- */

interface ActiveRun {
  session: RpcSession | null
  abortRequested: boolean
  tripReason: string | null
  agentEnded: () => void
  activity: ActivityBuffer | null
}

const activeRuns = new Map<string, ActiveRun>()
const activeBoards = new Set<string>()

/** Silence limit before the watchdog trips (default 5 minutes). */
const INACTIVITY_MS = Number(process.env.LOOP_INACTIVITY_MS ?? 300_000)

/** Precondition failure surfaced to the API as 409. */
export class RunRejected extends Error {}

class Trip extends Error {}

/* ---------- public API ---------- */

export async function startRun(cardId: string): Promise<Run> {
  const card = cards.getCard(cardId)
  if (!card || card.archivedAt) throw new RunRejected('Card not found')
  if (activeRuns.has(cardId)) throw new RunRejected('Run already active for this card')
  if (card.status !== 'ready') {
    throw new RunRejected(`Card must be in ready (currently ${card.status})`)
  }
  if (card.doneCondition.length === 0) {
    throw new RunRejected('Card has no verifier commands — set a done condition first')
  }
  const board = boards.getBoard(card.boardId)
  const project = board ? projects.getProject(board.projectId) : null
  if (!board || board.archivedAt || !project || project.archivedAt) {
    throw new RunRejected('Parent board or project is archived')
  }

  // LR-H6: register BEFORE the awaits so a concurrent startRun for the same
  // card loses the race here instead of destroying a live worktree.
  const controller: ActiveRun = {
    session: null,
    abortRequested: false,
    tripReason: null,
    agentEnded: () => undefined,
    activity: null,
  }
  activeRuns.set(cardId, controller)
  activeBoards.add(card.boardId)

  let worktree
  try {
    const tree = await gitClean(project.path)
    if (!tree.clean) {
      throw new RunRejected(`Working tree is not clean: ${tree.detail}. Commit or stash first.`)
    }
    worktree = await prepareWorktree(project.path, cardId)
  }
  catch (error) {
    activeRuns.delete(cardId)
    activeBoards.delete(card.boardId)
    if (error instanceof RunRejected) throw error
    throw new RunRejected(error instanceof Error ? error.message : String(error))
  }

  const runId = crypto.randomUUID()
  const now = new Date().toISOString()
  db.query(
    `INSERT INTO runs (id, card_id, board_id, pid, status, iterations, tokens, worktree, branch, started_at)
     VALUES (?, ?, ?, NULL, 'active', 0, 0, ?, ?, ?)`,
  ).run(runId, cardId, card.boardId, worktree.path, worktree.branch, now)
  cards.setCardStatus(cardId, 'running')
  broadcastCard(cardId)

  void execute(runId, card, project, worktree.path, controller)
    .catch(() => undefined)
    .finally(() => {
      activeRuns.delete(cardId)
      activeBoards.delete(card.boardId)
      void maybeDispatch(card.boardId)
    })

  return getRunById(runId) as Run
}

/** Human abort: fire the RPC abort without awaiting it, then kill. Awaiting
 * the response first can deadlock when the session never answers (LR-H2). */
export async function abortRun(cardId: string): Promise<boolean> {
  const controller = activeRuns.get(cardId)
  if (!controller) return false
  controller.abortRequested = true
  void controller.session?.abort().catch(() => undefined)
  void controller.session?.kill()
  return true
}

/** Buffered live lines of the card's active run (empty when none). */
export function getActivityLines(cardId: string): ActivityLine[] {
  return activeRuns.get(cardId)?.activity?.backlog() ?? []
}

/** Archive guards (LR-H3): refuse to shelve anything with a live run. */
export function hasActiveRun(cardId: string): boolean {
  return activeRuns.has(cardId)
}

export function boardHasActiveRun(boardId: string): boolean {
  return activeBoards.has(boardId)
}

export function projectHasActiveRun(projectId: string): boolean {
  for (const cardId of activeRuns.keys()) {
    const card = cards.getCard(cardId)
    const board = card ? boards.getBoard(card.boardId) : null
    if (board?.projectId === projectId) return true
  }
  return false
}

export function getRunDetail(cardId: string): { run: Run | null; iterations: Iteration[] } {
  const runRow = db
    .query('SELECT * FROM runs WHERE card_id = ? ORDER BY started_at DESC LIMIT 1')
    .get(cardId) as RunRow | null | undefined
  if (!runRow) return { run: null, iterations: [] }
  const iterationRows = db
    .query('SELECT * FROM iterations WHERE run_id = ? ORDER BY n ASC')
    .all(runRow.id) as IterationRow[]
  return { run: toRun(runRow), iterations: iterationRows.map(toIteration) }
}

function getRunById(runId: string): Run | null {
  const row = db.query('SELECT * FROM runs WHERE id = ?').get(runId) as
    | RunRow
    | null
    | undefined
  return row ? toRun(row) : null
}

/** Server restart recovery: orphaned active runs die with us; cards requeue. */
export function reconcileRuns(): void {
  const orphans = db
    .query("SELECT * FROM runs WHERE status = 'active'")
    .all() as RunRow[]
  const now = new Date().toISOString()
  const requeuedBoards = new Set<string>()
  for (const run of orphans) {
    db.query(
      "UPDATE runs SET status = 'error', reason = 'server restarted', ended_at = ? WHERE id = ?",
    ).run(now, run.id)
    const card = cards.getCard(run.card_id)
    if (card && (card.status === 'running' || card.status === 'verifying')) {
      cards.setCardStatus(card.id, 'ready')
      requeuedBoards.add(card.boardId)
    }
  }
  // LR-L6: requeued boards deserve a fresh dispatch pass.
  for (const boardId of requeuedBoards) {
    void maybeDispatch(boardId)
  }
}

/* ---------- dispatcher ---------- */

const dispatching = new Set<string>()

/**
 * Cards whose latest settle was aborted/error are barred from auto-dispatch
 * until a human moves them to ready (clearAutoSkip). Timestamp heuristics
 * cannot separate settle from a human requeue — both bump updated_at — so
 * the signal lives here, in memory. Manual Run bypasses it intentionally.
 */
const autoSkip = new Set<string>()

/** Called by the move route when a human moves a card to ready. */
export function clearAutoSkip(cardId: string): void {
  autoSkip.delete(cardId)
}

/** Eligibility: ready, has verifier, and not auto-skipped (LR-H4/LR-H5). */
function isEligible(card: Card): boolean {
  return (
    card.status === 'ready' &&
    card.doneCondition.length > 0 &&
    !autoSkip.has(card.id)
  )
}
export async function maybeDispatch(boardId: string): Promise<void> {
  const board = boards.getBoard(boardId)
  if (!board || !board.autoDispatch || board.archivedAt) return
  if (activeBoards.has(boardId) || dispatching.has(boardId)) return

  const next = cards.listCards(boardId).find(isEligible)
  if (!next) return

  dispatching.add(boardId)
  try {
    await startRun(next.id)
  }
  catch (error) {
    if (error instanceof RunRejected) {
      console.warn(`[dispatch] board ${boardId}: ${error.message}`)
      broadcast(boardId, { type: 'notice', message: `Dispatch skipped: ${error.message}` })
    }
    else {
      throw error
    }
  }
  finally {
    dispatching.delete(boardId)
  }
}

/* ---------- the loop ---------- */

function finishRun(runId: string, outcome: RunOutcome, reason: string | null, tokens: number): void {
  db.query(
    'UPDATE runs SET status = ?, reason = ?, tokens = ?, ended_at = ? WHERE id = ?',
  ).run(outcome, reason, tokens, new Date().toISOString(), runId)
}

async function execute(
  runId: string,
  card: Card,
  project: Project,
  cwd: string,
  controller: ActiveRun,
): Promise<void> {
  let lastError: string | null = null
  let lastSignature = ''
  let sameFailures = 0
  let tokensSeen = 0
  const deadline = Date.now() + card.maxMinutes * 60_000
  let session: RpcSession | null = null

  const settle = (outcome: RunOutcome, reason: string | null, next: CardStatus): void => {
    finishRun(runId, outcome, reason, tokensSeen)
    if (outcome === 'aborted' || outcome === 'error') autoSkip.add(card.id)
    cards.setCardStatus(card.id, next)
    broadcastCard(card.id)
    broadcast(card.boardId, { type: 'iteration', cardId: card.id })
    // Post-run hygiene: the main checkout must stay untouched.
    void gitClean(project.path).then((tree) => {
      if (!tree.clean) {
        console.warn(`[run] main checkout polluted during run ${runId}`)
        broadcast(card.boardId, {
          type: 'notice',
          message: 'Warning: the run left changes in the main checkout',
        })
      }
    })
  }

  try {
    let lastEventAt = Date.now()
    const activity = new ActivityBuffer((batch) => {
      broadcast(card.boardId, { type: 'activity', cardId: card.id, lines: batch })
    })
    controller.activity = activity
    session = await RpcSession.start(cwd, {
      onEvent: (event) => {
        lastEventAt = Date.now()
        activity.onRpcEvent(event)
        if (event.type === 'agent_end') controller.agentEnded()
      },
      onExit: () => controller.agentEnded(),
    })
    controller.session = session
    db.query('UPDATE runs SET pid = ? WHERE id = ?').run(session.pid, runId)
    activity.push('sys', `run started · pid ${session.pid} · ${cwd}`)
    await session.newSession()
    // LR-L1: create the flush timer only after a successful start.
    const flushTimer = setInterval(() => activity.tick(), 300)

    // Watchdog: silence while the agent holds the floor means a hang.
    // Verifier runs and state probes are legitimately agent-silent phases,
    // so the watchdog is only armed while awaiting agent completion.
    let awaitingAgent = false
    const watchdog = setInterval(() => {
      if (awaitingAgent && Date.now() - lastEventAt > INACTIVITY_MS) {
        const span =
          INACTIVITY_MS >= 60_000
            ? `${Math.round(INACTIVITY_MS / 60_000)}m`
            : `${Math.max(1, Math.round(INACTIVITY_MS / 1000))}s`
        controller.tripReason = `agent inactive for ${span} (watchdog)`
        void session?.kill()
      }
    }, 5_000)
    try {
    for (let n = 1; n <= card.maxIterations; n++) {
      if (controller.abortRequested) throw new Trip('__aborted__')
      if (Date.now() > deadline) throw new Trip(`time budget exceeded (${card.maxMinutes}m)`)

      const prompt = buildPrompt(card, n, lastError, cwd)
      const iterationId = crypto.randomUUID()
      db.query(
        'INSERT INTO iterations (id, run_id, n, prompt, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(iterationId, runId, n, prompt, new Date().toISOString())
      db.query('UPDATE runs SET iterations = ? WHERE id = ?').run(n, runId)
      broadcast(card.boardId, { type: 'iteration', cardId: card.id })
      activity.push('sys', `iteration ${n}/${card.maxIterations} dispatched`)

      const agentDone = new Promise<void>((resolve) => {
        controller.agentEnded = resolve
      })
      awaitingAgent = true
      await session.prompt(prompt)
      await agentDone
      awaitingAgent = false
      if (controller.abortRequested) throw new Trip('__aborted__')
      if (controller.tripReason) throw new Trip(controller.tripReason)

      const agentText = await session.getLastAssistantText().catch(() => null)

      let tokens: number | null = null
      let contextPercent = 0
      try {
        const state = await session.getState()
        tokens = state.contextUsage?.tokens ?? null
        // LR-M5: derive usage ourselves; the percent field's scale is
        // ambiguous across harness versions.
        const window = state.contextUsage?.contextWindow
        contextPercent =
          tokens !== null && window && window > 0 ? tokens / window : 0
      }
      catch {
        // state probe is best-effort; budgets use what we have
      }
      if (tokens !== null) {
        tokensSeen = Math.max(tokensSeen, tokens)
        if (tokensSeen > card.maxTokens) {
          throw new Trip(`token budget exceeded (${tokensSeen} > ${card.maxTokens})`)
        }
      }

      cards.setCardStatus(card.id, 'verifying')
      broadcastCard(card.id)
      activity.push('sys', `verifier: ${card.doneCondition.join(' && ')}`)

      const result = await verify(card.doneCondition, cwd)
      // LR-H2: an abort issued while the verifier ran must not be overridden.
      if (controller.abortRequested) throw new Trip('__aborted__')
      db.query(
        'UPDATE iterations SET agent_output = ?, exit_code = ?, verifier_output = ?, tokens = ?, ended_at = ? WHERE id = ?',
      ).run(
        agentText ? agentText.slice(0, 4000) : null,
        result.ok ? 0 : 1,
        result.digest,
        tokens,
        new Date().toISOString(),
        iterationId,
      )
      broadcast(card.boardId, { type: 'iteration', cardId: card.id })
      activity.push(
        result.ok ? 'sys' : 'error',
        `verifier exit ${result.ok ? 0 : 1}`,
      )

      if (result.ok) {
        settle('passed', null, 'review')
        return
      }

      lastError = result.digest
      sameFailures = result.signature === lastSignature ? sameFailures + 1 : 1
      lastSignature = result.signature
      if (sameFailures >= 3) {
        throw new Trip('same verifier failure 3 times in a row')
      }

      // Context hygiene: start a fresh session when the window fills up.
      if (contextPercent >= 0.8) {
        await session.newSession()
        activity.push('sys', 'new session (context hygiene)')
      }
      cards.setCardStatus(card.id, 'running')
      broadcastCard(card.id)
    }
    throw new Trip(`iteration budget exhausted (${card.maxIterations})`)
    }
    finally {
      clearInterval(watchdog)
      clearInterval(flushTimer)
    }
  }
  catch (error) {
    if (error instanceof Trip && error.message === '__aborted__') {
      settle('aborted', null, 'ready')
    }
    else if (error instanceof Trip) {
      settle('blocked', error.message, 'blocked')
    }
    else {
      const message = error instanceof Error ? error.message : String(error)
      if (controller.abortRequested) settle('aborted', null, 'ready')
      else settle('error', message.slice(0, 500), 'ready')
    }
  }
  finally {
    if (controller.activity) {
      controller.activity.push('sys', 'run finished')
      controller.activity.flush()
    }
    await session?.kill()
  }
}
