# Delete a task

A user removes one task with its `Borrar` button; that row disappears, other tasks stay, and the task stays gone after a reload.

## Sub-features

- `delete-remove` removes the chosen task and leaves the others.
- `delete-persist` keeps it removed after a page reload.

## How to get to it (user POV)

- Choose the button named `Borrar <title>` in the task row.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Delete one.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive delete`. The helper creates `Delete me` and `Keep me` through the API, loads the page, and chooses `Borrar Delete me`. The `Delete me` row disappears and `Keep me` stays. Artifacts: `delete-before.*` and `delete-after.*`.
- **Confirm stored state.** The saved `delete-after.api.json` holds only `Keep me`.
- **Reload.** The helper reloads the page. Only `Keep me` is listed.

## Gotchas

- There is no confirmation dialog, so one click deletes.
- The button name includes the title, so two tasks with the same title give two buttons with the same name. The helper uses distinct titles for that reason.
