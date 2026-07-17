import type { Card } from '@loop-room/shared'

/**
 * The default loop prompt. Future stages will version-override this per
 * column; today one honest template carries the whole discipline.
 */
export function buildPrompt(card: Card, iteration: number, lastError: string | null): string {
  const sections = [
    `You are iteration ${iteration} of ${card.maxIterations} on card "${card.title}".`,
    '',
    'GOAL',
    card.goal ?? card.title,
    '',
    'DONE CONDITION — verified externally by Loop Room. Never declare completion yourself; the verifier decides.',
    ...card.doneCondition.map((cmd) => `$ ${cmd}`),
    '',
    'RULES',
    '- Work directly in this repository; keep the patch minimal and reviewable.',
    '- Run the verifier commands yourself before finishing; fix what fails.',
    '- If the goal itself looks wrong, stop and explain instead of guessing.',
  ]
  if (lastError) {
    sections.push(
      '',
      'PREVIOUS ATTEMPT FAILED — verifier output:',
      lastError,
      'Do not repeat the same approach. Diagnose first, then patch.',
    )
  }
  return sections.join('\n')
}
