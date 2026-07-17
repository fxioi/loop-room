export interface ShellResult {
  code: number
  output: string
  timedOut: boolean
}

/** Runs a shell command in `cwd`, capturing combined output. */
export async function runShell(
  command: string,
  cwd: string,
  timeoutMs = 300_000,
): Promise<ShellResult> {
  const proc = Bun.spawn(['cmd', '/c', command], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    proc.kill()
  }, timeoutMs)
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout as ReadableStream<Uint8Array>).text(),
    new Response(proc.stderr as ReadableStream<Uint8Array>).text(),
  ])
  clearTimeout(timer)
  return {
    code,
    output: `${stdout}${stderr}`.trim(),
    timedOut,
  }
}

/** True when `cwd` is a git worktree with no uncommitted changes. */
export async function gitClean(cwd: string): Promise<{ clean: boolean; detail: string }> {
  const probe = await runShell('git rev-parse --is-inside-work-tree', cwd, 15_000)
  if (probe.code !== 0 || !probe.output.includes('true')) {
    return { clean: false, detail: 'not a git repository' }
  }
  const status = await runShell('git status --porcelain', cwd, 15_000)
  if (status.code !== 0) return { clean: false, detail: status.output }
  return status.output.length === 0
    ? { clean: true, detail: '' }
    : { clean: false, detail: `working tree has uncommitted changes` }
}
