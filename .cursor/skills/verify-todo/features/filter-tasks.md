# Filter tasks

The task page shows every stored task, only the open ones, or only the done ones. `Todas` is selected when the page loads. Reloading the page returns to `Todas`.

## Sub-features

- `filter-all` shows the open task and the done task, with `Todas` pressed.
- `filter-open` shows only the open task, with `Pendientes` pressed.
- `filter-done` shows only the done task, with `Completadas` pressed.
- `filter-all-again` shows both tasks again after returning to `Todas`.

## How to get to it (user POV)

- Open the app root. The group `Filtrar tareas` sits above the list, and `Todas` is pressed.
- Choose `Pendientes`, `Completadas`, or `Todas`. The choice is not written to the URL.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **All tasks.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive filter`. The helper creates `Still open` through the API, creates `Already done`, and marks that second task done with `PATCH`. Both rows appear. `Todas` has `aria-pressed="true"`. `Pendientes` and `Completadas` have `aria-pressed="false"`. Artifacts: `filter-all.*`.
- **Open tasks.** The same run chooses `Pendientes`. `Already done` disappears. `Still open` stays unchecked. `Pendientes` is pressed and the other two buttons are not. Artifacts: `filter-open.*`.
- **Done tasks.** The helper chooses `Completadas`. `Still open` disappears. `Already done` stays checked. `Completadas` is pressed and the other two buttons are not. Artifacts: `filter-done.*`.
- **All tasks again.** The helper chooses `Todas`. Both rows return, and `Todas` is pressed. Artifacts: `filter-all-again.*`.
- **Confirm stored state.** Each `api.json` is an unfiltered `GET /api/tasks`. It still holds `Still open` with `done` false and `Already done` with `done` true, in that order.

## Gotchas

- `Todas` calls `GET /api/tasks` with no `status`. `status=all` is a 400. The helper must not send it.
- The ARIA snapshot is the filtered page. `api.json` is the full stored list. One row on the page and two tasks in `api.json` is the expected proof.
- A reload selects `Todas` again, because the filter is not in the URL. This drive does not reload.
- The done fixture is created open, then marked done through the API. The action under test is the filter button.
- Adding and toggling while a filter is active is covered by `frontend/src/App.test.tsx`. This drive checks which seeded rows each button shows.
- A dirty baseline (another feature left tasks behind) fails the run before any step.
