# Complete all pending tasks

A user chooses `Completar todas` to mark every pending task done. The action covers tasks a filter hides, already-done tasks stay as they were, the button remains visible when nothing is pending, the status becomes `0 por hacer`, and the completed list survives a reload.

## Sub-features

- `complete-all-empty` shows `Completar todas` and `0 por hacer` on an empty list.
- `complete-all-after` marks every pending task done, including a task hidden by `Completadas`, and leaves the already-done task unchanged.
- `complete-all-visible` keeps `Completar todas` on the page when no pending task remains.
- `complete-all-noop` leaves stored tasks unchanged and shows no error when nothing is pending.
- `complete-all-persist` keeps both tasks done and `0 por hacer` after a page reload.

## How to get to it (user POV)

- Choose the button `Completar todas` under the list, next to `Borrar completadas`. It is always visible. There is no confirmation dialog.
- The status `N por hacer` sits above the list and becomes `0 por hacer` after every pending task is completed.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Empty list.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive complete-all`. The page shows the heading `Tareas`, zero list items, the button `Completar todas`, and the status `0 por hacer`. Artifacts: `complete-all-empty.*`.
- **Prepare fixtures.** The helper creates `Still open` and `Already done` through the API, marks `Already done` with `PATCH`, and reloads. Both rows appear, `Completar todas` is visible, and the status reads `1 por hacer`. Artifacts: `complete-all-before.*`.
- **Complete all.** The helper chooses `Completadas` so `Still open` is hidden, then chooses `Completar todas`. Both rows appear as done, `Completadas` stays pressed, and the status reads `0 por hacer`. Artifacts: `complete-all-after.*`.
- **Confirm stored state.** The saved `complete-all-after.api.json` holds `Still open` with `done` true and `Already done` with the same `id`, `title`, `done`, and `createdAt` it had before the click.
- **Button without pending tasks.** After the complete, `Completar todas` is still visible and the status still reads `0 por hacer`. Artifacts: `complete-all-visible.*`.
- **No pending tasks.** The helper chooses `Completar todas` again. The stored tasks stay the same and no alert appears. Artifacts: `complete-all-noop.*`.
- **Reload.** The helper reloads the page. Both tasks stay done, `Completar todas` is still visible, and the status still reads `0 por hacer`. Artifacts: `complete-all-persist.*`.

## Gotchas

- There is no confirmation dialog, so one click completes every pending task.
- The button name is exactly `Completar todas`. It sits next to `Borrar completadas`.
- Completing all pending tasks is not limited to the rows the active filter shows. Drive `Completadas` first so a hidden open task still becomes done.
- The status text is exactly `N por hacer`. After a successful complete, the expected proof is `0 por hacer`.
- The done fixture is created open, then marked done through the API. The action under test is `Completar todas`.
- `PATCH /api/tasks/pending` must not be confused with `PATCH /api/tasks/{id}`. Fixture setup still marks one row done by id.
- Assert by title. Ids keep growing during one launch.
- A dirty baseline (another feature left tasks behind) fails the run before any step.
