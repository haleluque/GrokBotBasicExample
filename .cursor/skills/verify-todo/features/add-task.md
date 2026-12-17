# Add a task

A user types a title and presses `Añadir`; the task appears at the end of the list, the input empties, and the task is still there after a reload.

## Sub-features

- `add-save` creates a task from a typed title and clears the input.
- `add-persist` keeps the task after a page reload.

## How to get to it (user POV)

- Type in the textbox `Nueva tarea`, then choose the button `Añadir`.
- Press Enter inside the textbox. The input sits in a form, so this submits it. The helper does not drive this path; drive it by hand if a change touches form handling.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Type and save.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive add`. The helper fills `Nueva tarea` with `Release checklist` and chooses `Añadir`. A list item `Release checklist` appears and the textbox is empty. Artifacts: `add-save.*`.
- **Confirm stored state.** The saved `add-save.api.json` holds exactly one task with title `Release checklist` and `done` set to `false`.
- **Reload.** The helper reloads the page. The item is still listed. Artifacts: `add-persist.*`.

## Gotchas

- The API accepts empty and whitespace titles today, and does not trim. Do not assert on those cases until validation exists, and update this file when it does.
- Data is in memory. Restarting the backend loses the task, so a reload proves the API kept it and a relaunch does not.
- A visible row alone is insufficient proof. The helper also reads the API.
