---
name: repo-map
description: "Read-only 10-line map of an unfamiliar repository: modules, entry points, data access, how tests run, framework versions. Use when starting work in a codebase you haven't seen."
argument-hint: "[optional focus area]"
effort: medium
disallowed-tools: Edit Write NotebookEdit
---

Read-only. Do not modify any files.

Map this repository in at most 10 lines:
1. Modules and entry points.
2. How database access works (ORM, where transactions are opened).
3. How tests run: the exact command and the config file.
4. Versions of the main frameworks (NestJS, ORM, Next.js, React, test runner) from package.json.
5. Anything unusual to know before changing code.

Focus area, if given: $ARGUMENTS
