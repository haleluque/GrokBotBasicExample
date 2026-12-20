---
name: verify-todo
description: Launch the todo app (Spring Boot API plus React web UI) in an isolated instance, drive it in a real browser like a user, and capture proof (ARIA snapshot, screenshot, API state). Use to verify any change to `frontend/` or `backend/` before claiming it works.
---

# Verify the todo app

The app is a task list. A user touches the React page in a browser. The page calls a Spring Boot API under `/api/tasks`, which keeps tasks in memory. Verify through the page, then confirm the stored state through the API as a second view.

Run every command from the repository root. One helper does everything:

```
node .cursor/skills/verify-todo/scripts/verify.mjs <launch|doctor|drive <feature>|cleanup>
```

Needs Java 21, Node 22 or newer, network access, and a Chromium-based browser. Maven does not need to be installed: the helper runs the Maven Wrapper in `backend/`, which downloads Maven on first use. If no browser is found, run `npx --prefix frontend playwright install chromium`.

## Launch

```
node .cursor/skills/verify-todo/scripts/verify.mjs launch
```

- Installs `frontend/node_modules` if missing, picks two free ports, starts the API (`backend/mvnw spring-boot:run`) and Vite, and prints `READY` with both URLs.
- Ready means: the API answers `GET /api/tasks` with `[]`, and Vite proxies that call to the same API. Data is in memory, so every launch starts empty and needs no seed or migration. The first run downloads Maven and its dependencies and can take a few minutes.
- Stop any other Vite dev server in this checkout first, including one started with `npm run dev:frontend`. Vite keeps a per-project lock in `frontend/node_modules/.vite/lock`, and launch fails with `vite:command-lock` while another one holds it.
- State is in `.verify/state.json`. Logs are in `.verify/logs/backend.log` and `frontend.log`.
- Isolation: ports are random and state is per checkout, so parallel worktrees do not clash. Launch refuses to start if this checkout still has a live instance. Run `cleanup` first and never drive an instance you did not start.

## Doctor

```
node .cursor/skills/verify-todo/scripts/verify.mjs doctor
```

Read-only. Checks that both processes run, that the root serves the `Tareas` page, and that the Vite proxy and the API return the same task list. Prints the git revision. It cannot prove the code under test is the code that launched, so relaunch after changing code the dev server does not hot-reload (everything under `backend/`).

Run doctor first whenever a drive behaves strangely.

## Drive

```
node .cursor/skills/verify-todo/scripts/verify.mjs drive <list|add|toggle|delete|filter|edit|count|clear|complete-all>
```

Each feature opens the page in headless Chromium and acts through accessible roles and names, the way a user would. Selectors used by the helper and by the feature files:

| Element | Role and name |
| --- | --- |
| Page title | heading `Tareas` |
| New task input | textbox `Nueva tarea` |
| Add button | button `Añadir` |
| Error message | alert |
| A task row | listitem containing the title |
| Done toggle | checkbox named with the task title |
| Delete button | button `Borrar <title>` |
| Clear completed | button `Borrar completadas` |
| Complete all | button `Completar todas` |
| Edit button | button `Editar <title>` |
| Title being edited | textbox `Título de <title>` |
| Save title | button `Guardar` |
| Cancel title edit | button `Cancelar` |
| Filter group | group `Filtrar tareas` |
| All tasks | button `Todas` |
| Open tasks | button `Pendientes` |
| Done tasks | button `Completadas` |
| Open-task count | status `"N por hacer"` |

Rules the helper enforces:

- The baseline must be an empty task list. A dirty baseline fails the run. Each feature deletes its fixtures through the API when it ends, so features can run back to back on one instance.
- Fixtures are created through `POST /api/tasks`. The action under test always goes through the UI.
- Any browser console error, page error, or HTTP status 400 or above fails the feature.
- Task ids keep increasing during one launch. Assert titles, not ids.

The feature recipes live in [features/](features/README.md). Read the matching file before driving.

## Evidence

Proof goes to `.verify/artifacts/<runId>/<feature>/`. For every step the helper writes:

- `<step>.png`: screenshot of the page.
- `<step>.aria.txt`: ARIA snapshot of what the user sees.
- `<step>.api.json`: `GET /api/tasks` taken at the same moment, as the second view of stored state.

A failure also writes `FAILURE.png`. Proof standards:

- Exercise the real user path in the browser. Do not call the API to do the thing being tested.
- Capture the state after the action, and confirm it survives a page reload.
- A passing line in the output is not proof. Open one artifact and check it shows what the change claims.
- Cite the artifact paths in a PR description.

## Cleanup

```
node .cursor/skills/verify-todo/scripts/verify.mjs cleanup
```

Stops only the two process trees recorded in `.verify/state.json` and removes the state file. Never kill by process name. Cleanup keeps `.verify/artifacts/` and `.verify/logs/`. `.verify/` is gitignored.

Run cleanup after a failed attempt too, so no server keeps a port.

## Known gaps

- The API error alert (`role=alert`) is not covered: it needs a failing API, and the helper does not break the backend.
