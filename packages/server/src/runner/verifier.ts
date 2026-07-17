import { runShell } from './shell'

export interface VerifyResult {
  ok: boolean
  /** Tail of the combined log, fed back into the next prompt on failure. */
  digest: string
  /** Failing command + output tail; used by the same-error circuit breaker. */
  signature: string
}

/**
 * The external verifier. Runs the card's done-condition commands in order,
 * stops at the first failure. The model is never asked whether it succeeded.
 */
export async function verify(commands: string[], cwd: string): Promise<VerifyResult> {
  const log: string[] = []
  for (const cmd of commands) {
    const result = await runShell(cmd, cwd)
    log.push(`$ ${cmd}\n${result.output}\n(exit ${result.code})`)
    if (result.code !== 0) {
      const tail = result.output.slice(-200)
      return {
        ok: false,
        digest: log.join('\n').slice(-2000),
        signature: `${cmd}::${tail}`,
      }
    }
  }
  return { ok: true, digest: log.join('\n').slice(-2000), signature: '' }
}
