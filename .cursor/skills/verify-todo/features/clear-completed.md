# Clear completed tasks

A user chooses `Borrar completadas` to remove every done task. Open tasks stay, the button remains visible when nothing is done, the status `N por hacer` stays consistent with the open tasks, and the remaining list survives a reload.

## Sub-features

- `clear-empty` shows `Borrar completadas` and `0 por hacer` on an empty list.
- `clear-remove` deletes every done task and leaves the open ones. The status stays `1 por hacer` because the open task is unchanged.
- `clear-visible` keeps `Borrar completadas` on the page when no completed task remains.
- `clear-persist` keeps the open tasks, the missing completed ones, and `1 por hacer` after a page reload.

## How to get to it (user POV)

- Choose the button `Borrar completadas` under the list. It is always visible. There is no confirmation dialog.
- The status `N por hacer` sits above the list and updates after the clear.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Empty list.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive clear`. The page shows the heading `Tareas`, zero list items, the button `Borrar completadas`, and the status `0 por hacer`. Artifacts: `clear-empty.*`.
- **Clear completed.** The helper creates `Keep open` and `Already done` through the API, marks `Already done` with `PATCH`, and reloads. Both rows appear, `Borrar completadas` is visible, and the status reads `1 por hacer`. Artifacts: `clear-before.*`. The helper chooses `Borrar completadas`. `Already done` disappears, `Keep open` stays, and the status still reads `1 por hacer`. Artifacts: `clear-after.*`.
- **Confirm stored state.** The saved `clear-after.api.json` holds only `Keep open` with `done` false.
- **Button without completed tasks.** After the clear, `Borrar completadas` is still visible, no checkbox is checked, and the status still reads `1 por hacer`. Artifacts: `clear-visible.*`.
- **Reload.** The helper reloads the page. Only `Keep open` is listed, still not done, `Borrar completadas` is still visible, and the status still reads `1 por hacer`. Artifacts: `clear-persist.*`.

## Gotchas

- There is no confirmation dialog, so one click clears every completed task.
- The button name is exactly `Borrar completadas`. A row delete button is `Borrar <title>`. The helper uses distinct titles so those names do not collide.
- The status text is exactly `N por hacer`. Clearing completed tasks does not change how many tasks are open, so `1 por hacer` before and after the clear is the expected proof when one open task remains.
- The done fixture is created open, then marked done through the API. The action under test is `Borrar completadas`.
- `DELETE /api/tasks/completed` must not be confused with `DELETE /api/tasks/{id}`. Fixture cleanup still deletes leftover rows by id.
- Assert by title. Ids keep growing during one launch.
- A dirty baseline (another feature left tasks behind) fails the run before any step.
