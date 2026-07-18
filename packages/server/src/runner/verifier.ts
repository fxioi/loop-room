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
      const note = result.timedOut ? '(timed out) ' : ''
      return {
        ok: false,
        digest: `${log.join('\n')}\n${note}`.slice(-2000),
        // LR-M4: collapse digits so volatile timings don't defeat the x3 trip.
        signature: `${cmd}::${note}${tail}`.replaceAll(/\d+/g, '#'),
      }
    }
  }
  return { ok: true, digest: log.join('\n').slice(-2000), signature: '' }
}
