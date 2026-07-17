# RULES

- Never declare completion yourself. Done = acceptance criteria checked
  against the original request + verifier commands exit 0.
- Run `bun run typecheck` and `bun run build` before any commit.
  Exit codes decide, never self-assessment.
- No stubs, placeholders, fake data, or minimal implementations
  relabeled as done.
- Same error three times: stop, report, ask — do not thrash.
