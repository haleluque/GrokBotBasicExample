# Count open tasks

The task page shows how many stored tasks are still open, as a status with the exact text `N por hacer`. The number comes from `X-Total-Count` on `GET /api/tasks?status=open&size=1` and stays the same when the visible filter changes.

## Sub-features

- `count-empty` shows `0 por hacer` on an empty list.
- `count-add` raises the count after a task is added through the page.
- `count-toggle-done` and `count-toggle-undo` lower and restore the count when a task is marked done and then reopened.
- `count-filter-open`, `count-filter-done`, and `count-filter-all` keep the same open count while `Pendientes`, `Completadas`, and `Todas` change which rows are listed.
- `count-delete` lowers the count after an open task is removed.
- `count-persist` keeps the count after a page reload.

## How to get to it (user POV)

- Open the app root. The status sits above the list and loads on its own.
- Add a task, mark or unmark a row, or delete a row. The status updates after the change.
- Choose `Todas`, `Pendientes`, or `Completadas`. The listed rows change. The status still reports every open task.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Empty count.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive count`. The page shows the heading `Tareas`, the status `0 por hacer`, zero list items, and no alert. Artifacts: `count-empty.*`.
- **Add.** The same run types `Count open` and chooses `Añadir`. The row appears and the status reads `1 por hacer`. Artifacts: `count-add.*`. The saved `count-add.api.json` holds one open task.
- **Toggle.** The helper adds `Count done`, marks it done, and the status reads `1 por hacer`. Artifacts: `count-toggle-done.*`. It unmarks the same row and the status reads `2 por hacer`. Artifacts: `count-toggle-undo.*`. It marks `Count done` done again so one task stays open.
- **Filter.** The helper chooses `Pendientes`, then `Completadas`, then `Todas`. Each time the status still reads `1 por hacer`. Artifacts: `count-filter-open.*`, `count-filter-done.*`, `count-filter-all.*`.
- **Delete.** The helper chooses `Borrar Count open`. The open row disappears and the status reads `0 por hacer`. Artifacts: `count-delete.*`. The saved `count-delete.api.json` holds only `Count done` with `done` true.
- **Reload.** The helper reloads the page. The status still reads `0 por hacer` and `Count done` is listed. Artifacts: `count-persist.*`.

## Gotchas

- The status text is exactly `N por hacer`, including `0 por hacer`. Match the accessible name with `exact`.
- `N` is the `X-Total-Count` header of `GET /api/tasks?status=open&size=1`, not the number of rows on the filtered page. One visible done row and `1 por hacer` can both be correct when a different task is still open; in this drive the remaining open task is hidden on `Completadas`, so the page shows the done row while the status stays `1 por hacer`.
- Changing `Todas` / `Pendientes` / `Completadas` must not change the status.
- `Todas` calls `GET /api/tasks` with no `status`. The count request is a separate `GET` with `status=open` and `size=1`.
- A dirty baseline (another feature left tasks behind) fails the run before any step.
