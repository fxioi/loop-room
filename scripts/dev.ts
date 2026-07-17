/**
 * Local dev orchestrator: starts server (Hono, :3000) and web (Vite, :5173)
 * side by side. When either child exits, the other is killed and the exit
 * code is passed through.
 */

const children = [
  { name: 'server', cwd: 'packages/server' },
  { name: 'web', cwd: 'packages/web' },
].map(({ cwd }) =>
  Bun.spawn(['bun', 'run', 'dev'], {
    cwd,
    env: process.env,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  }),
)

console.log('[dev] server -> http://localhost:3000 (Hono API)')
console.log('[dev] web    -> http://localhost:5173 (Vite, /api proxied)')

const shutdown = (): void => {
  for (const child of children) child.kill()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

const exitCode = await Promise.race(children.map((child) => child.exited))
shutdown()
process.exit(exitCode)

export {}
