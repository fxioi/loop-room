import type { ActivityLine } from '@loop-room/shared'

const CAP = 300
const FLUSH_MS = 300

/**
 * Normalizes raw omp RPC events into display lines of the unified loop
 * timeline. Text/thinking deltas coalesce into FLUSH_MS batches; tool calls
 * and engine milestones are line-per-event. Ring-buffered per run so a
 * client opening mid-run can replay; the stream itself relays over SSE.
 */
export class ActivityBuffer {
  private readonly lines: ActivityLine[] = []
  private textBuf = ''
  private thinkBuf = ''

  constructor(private readonly emit: (batch: ActivityLine[]) => void) {}

  private stamp(): string {
    return new Date().toISOString().slice(11, 19)
  }

  private append(line: ActivityLine): void {
    this.lines.push(line)
    if (this.lines.length > CAP) this.lines.splice(0, this.lines.length - CAP)
  }

  /** Flushes coalesced deltas; called on a timer and before non-text lines. */
  flush(): void {
    const batch: ActivityLine[] = []
    if (this.thinkBuf) {
      batch.push({ ts: this.stamp(), kind: 'think', text: this.thinkBuf })
      this.thinkBuf = ''
    }
    if (this.textBuf) {
      batch.push({ ts: this.stamp(), kind: 'text', text: this.textBuf })
      this.textBuf = ''
    }
    for (const line of batch) this.append(line)
    if (batch.length > 0) this.emit(batch)
  }

  /** Raw RPC event → display lines. */
  onRpcEvent(event: Record<string, unknown>): void {
    if (event.type === 'message_update') {
      const delta = readDelta(event)
      if (delta?.kind === 'text') this.textBuf += delta.text
      if (delta?.kind === 'think') this.thinkBuf += delta.text
      return
    }
    if (event.type === 'tool_execution_start') {
      const name = typeof event.toolName === 'string' ? event.toolName : 'tool'
      this.push('tool', `${name} ${briefInput(event)}`.trim())
      return
    }
    if (event.type === 'turn_start') this.push('sys', 'turn started')
    if (event.type === 'auto_compaction_start') this.push('sys', 'context compaction')
    if (event.type === 'auto_retry_start') this.push('sys', 'retrying model call')
  }

  /** Engine milestone → display line. */
  push(kind: ActivityLine['kind'], text: string): void {
    this.flush()
    const line = { ts: this.stamp(), kind, text }
    this.append(line)
    this.emit([line])
  }

  /** Timed flush drains delta buffers. */
  tick(): void {
    this.flush()
  }

  backlog(): ActivityLine[] {
    return [...this.lines]
  }
}

function readDelta(event: Record<string, unknown>): { kind: 'text' | 'think'; text: string } | null {
  if (!('assistantMessageEvent' in event)) return null
  const sub = event.assistantMessageEvent
  if (!sub || typeof sub !== 'object') return null
  if (!('type' in sub) || !('delta' in sub)) return null
  const type = (sub as { type: unknown }).type
  const delta = (sub as { delta: unknown }).delta
  if (typeof delta !== 'string' || delta.length === 0) return null
  if (type === 'text_delta') return { kind: 'text', text: delta }
  if (type === 'thinking_delta') return { kind: 'think', text: delta }
  return null
}

/** One-glance summary of a tool call's input. */
function briefInput(event: Record<string, unknown>): string {
  const input = 'input' in event ? event.input : 'args' in event ? event.args : null
  if (!input || typeof input !== 'object') return ''
  const record = input as Record<string, unknown>
  for (const key of ['command', 'path', 'file', 'pattern', 'query', 'url']) {
    const value = record[key]
    if (typeof value === 'string' && value.length > 0) {
      return value.length > 90 ? `${value.slice(0, 90)}…` : value
    }
  }
  return ''
}
