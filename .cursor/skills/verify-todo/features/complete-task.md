# Complete a task

A user ticks the checkbox next to a task to mark it done, and unticks it to undo. The title shows struck through while done, and the state survives a reload.

## Sub-features

- `toggle-done` marks a task done.
- `toggle-persist` keeps the done state after a reload.
- `toggle-undo` marks the task as not done again.

## How to get to it (user POV)

- Click the checkbox in a task row. Its accessible name is the task title.

## Driving it with the verify helper

Preconditions:

- A fresh instance is healthy and the task list is empty.

- **Mark done.** Run `node .cursor/skills/verify-todo/scripts/verify.mjs drive toggle`. The helper creates `Toggle me` through the API, loads the page, and clicks the checkbox named `Toggle me`. The checkbox becomes checked. Artifacts: `toggle-done.*`, whose `api.json` shows `done` as `true`.
- **Reload.** The helper reloads the page. The checkbox is still checked.
- **Undo.** The helper clicks the checkbox again. It becomes unchecked and the API shows `done` as `false`. Artifacts: `toggle-undo.*`.

## Gotchas

- The checkbox updates after the API answers, not on click. Wait for the checked state; do not use Playwright `check()`, which asserts the state immediately and fails.
- The strikethrough is a style, so it is not in the ARIA snapshot. Read it from the screenshot.
- Assert by title. Ids keep growing during one launch.
