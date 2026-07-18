/** Minimal JSONL client for `omp --mode rpc`. */

export interface RpcEventHandlers {
  onEvent: (event: Record<string, unknown>) => void
  onExit: (code: number | null) => void
}

interface PendingCommand {
  resolve: (data: unknown) => void
  reject: (error: Error) => void
}

export class RpcSession {
  private seq = 0
  private readonly pending = new Map<string, PendingCommand>()
  private readonly stdin: Bun.FileSink

  private constructor(
    private readonly proc: Bun.Subprocess,
    handlers: RpcEventHandlers,
  ) {
    if (!proc.stdin || typeof proc.stdin === 'number') {
      throw new Error('omp stdin pipe unavailable')
    }
    this.stdin = proc.stdin
    void this.pump(handlers)
    this.proc.exited.then((code) => {
      this.readyReject(new Error(`omp exited before ready (code ${code})`))
      for (const p of this.pending.values()) {
        p.reject(new Error(`omp exited (code ${code})`))
      }
      this.pending.clear()
      handlers.onExit(code)
    })
  }

  /** OS process id, recorded on the run row for audit. */
  get pid(): number {
    return this.proc.pid
  }

  /** Spawns omp in `cwd` and waits for its ready frame. */
  static async start(cwd: string, handlers: RpcEventHandlers): Promise<RpcSession> {
    const bin = process.env.OMP_BIN ?? 'omp'
    const proc = Bun.spawn([bin, '--mode', 'rpc'], {
      cwd,
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env: process.env,
    })
    const session = new RpcSession(proc, handlers)
    try {
      await session.waitReady()
    }
    catch (error) {
      await session.kill()
      throw error
    }
    return session
  }

  private readyResolve!: () => void
  private readyReject!: (error: Error) => void
  private readonly readyPromise = new Promise<void>((resolve, reject) => {
    this.readyResolve = resolve
    this.readyReject = reject
  })

  /** LR-H1: omp may start yet never print the ready frame — bound the wait. */
  private waitReady(): Promise<void> {
    const timeoutMs = Number(process.env.LOOP_READY_TIMEOUT_MS ?? 30_000)
    return Promise.race([
      this.readyPromise,
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error(`omp ready timeout after ${timeoutMs}ms`)),
          timeoutMs,
        )
      }),
    ])
  }

  private async pump(handlers: RpcEventHandlers): Promise<void> {
    const reader = (this.proc.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          if (!line) continue
          this.dispatch(line, handlers)
        }
      }
    }
    catch {
      // stream closed; exit handler covers the rest
    }
  }

  private dispatch(line: string, handlers: RpcEventHandlers): void {
    let frame: Record<string, unknown>
    try {
      frame = JSON.parse(line) as Record<string, unknown>
    }
    catch {
      return
    }
    if (frame.type === 'ready') {
      this.readyResolve()
      return
    }
    if (frame.type === 'response' && typeof frame.id === 'string') {
      const p = this.pending.get(frame.id)
      if (p) {
        this.pending.delete(frame.id)
        if (frame.success === false) {
          p.reject(new Error(String(frame.error ?? 'rpc command failed')))
        }
        else {
          p.resolve(frame.data)
        }
        return
      }
    }
    handlers.onEvent(frame)
  }

  /** Sends a command and awaits its response frame. */
  command<T = unknown>(cmd: Record<string, unknown>): Promise<T> {
    const id = `req_${++this.seq}`
    const promise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (data: unknown) => void,
        reject,
      })
    })
    this.stdin.write(`${JSON.stringify({ id, ...cmd })}\n`)
    return promise
  }

  prompt(message: string): Promise<unknown> {
    return this.command({ type: 'prompt', message })
  }

  newSession(): Promise<unknown> {
    return this.command({ type: 'new_session' })
  }

  abort(): Promise<unknown> {
    return this.command({ type: 'abort' })
  }

  getState(): Promise<{
    contextUsage?: { tokens?: number; contextWindow?: number; percent?: number }
  }> {
    return this.command({ type: 'get_state' })
  }

  /** The agent's last assistant message; null when unavailable. */
  async getLastAssistantText(): Promise<string | null> {
    const data: unknown = await this.command({ type: 'get_last_assistant_text' })
    if (typeof data === 'string') return data
    if (data && typeof data === 'object' && 'text' in data) {
      const text = data.text
      return typeof text === 'string' ? text : null
    }
    return null
  }

  /**
   * Stop chain: close stdin (omp exits on its dead-man switch), then
   * taskkill /T /F as the last resort for the whole tree. Never awaits
   * process exit indefinitely.
   */
  async kill(): Promise<void> {
    try {
      this.stdin.end()
    }
    catch {
      // already closed
    }
    const exited = await Promise.race([
      this.proc.exited.then(() => true),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000)),
    ])
    if (!exited) {
      try {
        Bun.spawn(['taskkill', '/pid', String(this.proc.pid), '/t', '/f'], {
          stdout: 'ignore',
          stderr: 'ignore',
        })
      }
      catch {
        this.proc.kill()
      }
      await Promise.race([
        this.proc.exited,
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]).catch(() => undefined)
    }
  }
}
