# Edit a task title

A user changes the title of one task. A blank title is refused, cancel puts the row back, and a saved title is still there after a reload.

## Sub-features

- `edit-cancel` leaves the stored title unchanged when the user discards the editor.
- `edit-reject-empty` and `edit-reject-blank` keep the row in edit mode and show an alert when the title is empty or whitespace.
- `edit-save` stores the trimmed title and leaves `done` and `createdAt` unchanged.
- `edit-persist` keeps the new title after a page reload.

## How to get to it (user POV)

- Choose the button `Editar <title>` on a row. The title becomes a textbox named `Título de <title>`, filled with the current title, next to `Guardar` and `Cancelar`.
- Choose `Guardar`, or press Enter in the textbox, to save. Press Escape to cancel. Leaving the textbox does not save or cancel. The helper uses the buttons.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Cancel.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive edit`. The helper creates `Edit me` and `Leave me` through the API and loads the page. It chooses `Editar Edit me`, replaces the text with `Not this`, and chooses `Cancelar`. The textbox closes and the row still shows `Edit me`. `Leave me` stays. Artifacts: `edit-cancel.*`. The saved `edit-cancel.api.json` still holds both original tasks.
- **Reject empty and blank.** The same run opens the editor again and saves an empty title, then `   `. Each time an alert with the exact text `Escribe un título antes de guardar.` is shown, the textbox `Título de Edit me` stays open with what was typed, and the stored title is still `Edit me`. The expected `HTTP 400 PUT` lines are removed from the failure list; any other error still fails the run. Artifacts: `edit-reject-empty.*`, `edit-reject-blank.*`.
- **Save.** The helper fills that open textbox with `  Revised title  ` (two spaces on each side) and chooses `Guardar`. The alert is gone, the row shows `Revised title`, and `Leave me` stays. Artifacts: `edit-save.*`.
- **Confirm stored state.** The saved `edit-save.api.json` holds `Edit me`'s id with title exactly `Revised title`, the same `done` and `createdAt` as before the edit, and `Leave me` unchanged.
- **Reload.** The helper reloads the page. `Revised title` and `Leave me` are both listed, and `Revised title` is still not done. Artifacts: `edit-persist.*`.

## Gotchas

- The blank-title alert is `Escribe un título antes de guardar.` Creating a task uses a different sentence, `Escribe un título antes de añadir la tarea.` One must not be accepted for the other.
- Saving sends `PUT /api/tasks/{id}` with `{"title": ...}`. The API trims the title and does not change `done` or `createdAt`. The helper types surrounding spaces on purpose. Saving the same title also uses `PUT`.
- `PATCH` is only the done toggle. A title edit must not mark the task done or not done.
- Blur does not save or cancel. The helper commits with `Guardar` and discards with `Cancelar`.
- The editor can sit on the page together with `Nueva tarea`. This drive does not use the add form.
- The helper tolerates the 400 only inside the reject steps. Do not widen that exception.
- Assert by title. Ids keep growing during one launch.
