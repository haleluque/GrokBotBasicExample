# Add a task

A user types a title and presses `Añadir`; the task appears at the end of the list, the input empties, and the task is still there after a reload.

## Sub-features

- `add-reject-empty` and `add-reject-blank` show that an empty or whitespace-only title is refused: an alert appears, no row is added, and the API stores nothing.
- `add-save` creates a task from a typed title (typed with surrounding spaces, stored trimmed) and clears the input.
- `add-persist` keeps the task after a page reload.

## How to get to it (user POV)

- Type in the textbox `Nueva tarea`, then choose the button `Añadir`.
- Press Enter inside the textbox. The input sits in a form, so this submits it. The helper does not drive this path; drive it by hand if a change touches form handling.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Reject empty and blank.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive add`. The helper first submits an empty textbox, then `   `. Each time an alert with the exact text `Escribe un título antes de añadir la tarea.` appears, no list item exists, and `add-reject-*.api.json` is `[]`. The expected `HTTP 400 POST` lines are removed from the failure list; any other error still fails the run. Artifacts: `add-reject-empty.*`, `add-reject-blank.*`.
- **Type and save.** The same run fills `Nueva tarea` with `  Release checklist  ` (two spaces on each side) and chooses `Añadir`. The alert is gone, a list item `Release checklist` appears and the textbox is empty. Artifacts: `add-save.*`.
- **Confirm stored state.** The saved `add-save.api.json` holds exactly one task with title exactly `Release checklist` (trimmed) and `done` set to `false`.
- **Reload.** The helper reloads the page. The item is still listed. Artifacts: `add-persist.*`.

## Gotchas

- The API rejects null, missing, empty and blank titles with 400 and trims valid ones. The UI shows `Escribe un título antes de añadir la tarea.` for that 400. Null and missing titles cannot be sent from the UI; they are covered by `TaskControllerTest`.
- The helper tolerates the 400 only inside the reject steps. Do not widen that exception.
- Data is in memory. Restarting the backend loses the task, so a reload proves the API kept it and a relaunch does not.
- A visible row alone is insufficient proof. The helper also reads the API.
