# List tasks

The task page shows every stored task in creation order, or an empty list when there are none, with no error message.

## Sub-features

- `list-empty` shows no rows and no error when nothing is stored.
- `list-populated` shows one row per stored task, each with an unchecked checkbox, its title, and a delete button.

## How to get to it (user POV)

- Open the app root in a browser. The page loads the list on its own. There is no other entry point.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Empty list.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive list`. The page shows the heading `Tareas`, zero list items, and no alert. Artifacts: `list-empty.*`.
- **Populated list.** The helper creates `Quarterly plan` and `Grocery list` through the API, then reloads. Both rows appear, no checkbox is checked, and `GET /api/tasks` returns the titles in that order. Artifacts: `list-populated.*`.

## Gotchas

- Seeding uses the API only to create fixtures. The list itself is read through the page.
- Order is creation order, so a seeded task created later appears below.
- A dirty baseline (another feature left tasks behind) fails the run before any step.
