---
name: diagnose
description: "Read-only root-cause analysis before any code change: maps the flow with file:line, ranks root causes, proposes two fix options with trade-offs. Use for slow endpoints, race conditions, wrong behavior, or before implementing a feature."
argument-hint: "[task or symptom]"
effort: high
disallowed-tools: Edit Write NotebookEdit
---

Read-only. Do not modify any files.

Task: $ARGUMENTS

Read `SESSION.md` first if it exists, and use its acceptance criteria and constraints.

1. Map the flow from entry point to data access (controller -> service -> repository/ORM -> DB, or page -> component -> fetch), with file:line for each hop.
2. List the root causes or bottlenecks, ranked by impact. For each: file:line, the mechanism (why it is slow or wrong, not just the symptom), and how we could prove it with a test or a measurement.
3. Propose 2 fix options. For each: the change, the trade-offs (complexity, performance, consistency, backward compatibility), and what could break.
4. List what you are unsure about or had to assume.

Keep it under 40 lines. No code yet. For known problem shapes, use the `optimize-patterns` and `slice-patterns` skills.
