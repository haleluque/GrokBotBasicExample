# Todo verification map

This directory is the maintained source for verifying the user-facing behavior of the todo app. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-todo/scripts/verify.mjs launch`. The instance starts with no tasks.
- Run `node .cursor/skills/verify-todo/scripts/verify.mjs doctor` and require `OK: instance is worth driving`.
- Never drive an instance that was not started by this verification run.

## Driving conventions

- Start every recipe from an empty task list. The helper fails a drive whose baseline is not empty.
- Prefer ARIA roles and accessible names over CSS selectors or DOM position. The names are in the table in `SKILL.md`.
- Treat every name as literal, including the Spanish labels `Nueva tarea`, `Añadir`, and `Borrar <title>`.
- Run a feature with `node .cursor/skills/verify-todo/scripts/verify.mjs drive <feature-id>`.
- Fixtures are created through the API and removed by the helper at the end of each feature. Proof artifacts are never removed.

## Proof and skip reporting

- UI proof is an ARIA snapshot and a screenshot of the page after the action.
- Mutation proof includes a read-only second view: the `GET /api/tasks` body saved next to each snapshot.
- Persistence proof reloads the page and shows the same state.
- Record the feature ID and the step name with every artifact. The helper names files by step.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with the verify helper` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [List tasks](./list-tasks.md) covers the empty list and a populated list. Feature ID `list`.
- [Add a task](./add-task.md) covers typing a title, saving it, and persistence. Feature ID `add`.
- [Complete a task](./complete-task.md) covers marking a task done, undoing it, and persistence. Feature ID `toggle`.
- [Delete a task](./delete-task.md) covers removing one task without touching the others. Feature ID `delete`.
- [Filter tasks](./filter-tasks.md) covers all tasks, open tasks, and done tasks. Feature ID `filter`.
- [Edit a task title](./edit-task.md) covers saving a new title, rejecting a blank one, cancelling, and persistence. Feature ID `edit`.
- [Count open tasks](./pending-count.md) covers the open-task counter on load, after add, toggle, and delete, and while the filter changes. Feature ID `count`.
- [Clear completed tasks](./clear-completed.md) covers removing every done task, keeping open ones, the always-visible button, the open-task count, and persistence. Feature ID `clear`.
- [Complete all pending tasks](./complete-all.md) covers marking every pending task done, including tasks hidden by a filter, leaving already-done tasks unchanged, the always-visible button, `0 por hacer`, and persistence. Feature ID `complete-all`.
