import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runShell } from './shell'

export interface Worktree {
  path: string
  branch: string
}

/**
 * Prepares an isolated worktree for a card run:
 * `<repo>/.lr/runs/<id8>` on branch `card/<id8>`, locked against gc.
 * `.lr/` is added to .git/info/exclude (repo files stay untouched) so the
 * main tree never looks dirty because of our own scratch space.
 * A previous run's worktree/branch for the same card is recycled.
 */
export async function prepareWorktree(repoPath: string, cardId: string): Promise<Worktree> {
  const short = cardId.replaceAll('-', '').slice(0, 8)
  const branch = `card/${short}`
  const dir = `.lr/runs/${short}`
  const path = resolve(repoPath, dir)

  const excludeFile = resolve(repoPath, '.git/info/exclude')
  if (existsSync(excludeFile) && !readFileSync(excludeFile, 'utf8').includes('.lr/')) {
    appendFileSync(excludeFile, '\n.lr/\n')
  }

  if (existsSync(path)) {
    // Previous runs lock their worktree against gc; unlock before recycling
    // (ignore the error when it was never locked).
    await runShell(`git worktree unlock ${dir}`, repoPath, 15_000)
    const remove = await runShell(`git worktree remove --force ${dir}`, repoPath, 30_000)
    if (remove.code !== 0) {
      throw new Error(`git worktree remove failed: ${remove.output.slice(0, 300)}`)
    }
  }
  await runShell(`git branch -D ${branch}`, repoPath, 15_000)

  const add = await runShell(`git worktree add ${dir} -b ${branch}`, repoPath, 60_000)
  if (add.code !== 0) {
    throw new Error(`git worktree add failed: ${add.output.slice(0, 300)}`)
  }
  await runShell(`git worktree lock ${dir}`, repoPath, 15_000)
  return { path, branch }
}
