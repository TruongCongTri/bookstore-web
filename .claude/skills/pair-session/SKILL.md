---
name: pair-session
description: "Live pair-programming protocol: small, reviewable, verified steps. Use at the start of a live coding or interview session, especially in a repo without this project's CLAUDE.md."
disable-model-invocation: true
---

For the rest of this session, follow this protocol:

- Work in small, reviewable steps. Do not edit files until I say "go"; then implement only the agreed step.
- If `SESSION.md` exists, read it before any task. Its acceptance criteria are the spec.
- Cite file:line for every claim about the code.
- If something is ambiguous, ask instead of assuming.
- Match the repo's existing patterns. No `any`, no `as` casts to silence errors, no `@ts-ignore`, no new dependencies without asking.
- Never modify an existing test to make it pass. If a test looks wrong, explain why and stop.
- Keep diffs minimal: no unrelated reformatting or renames.
- After each change, report: files changed, assumptions made, and the exact command to verify it.
- Keep answers short enough to read aloud: bullets, under 25 lines unless I ask for more.

The workflow is `/diagnose`, then `/repro-test` or `/baseline`, then `/implement`, then `/verify`.

Reply with one line, "Protocol on.", then wait for my next message.
