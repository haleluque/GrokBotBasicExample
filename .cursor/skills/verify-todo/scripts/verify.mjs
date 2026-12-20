#!/usr/bin/env node
// Verification harness for the todo app. Usage:
//   node .cursor/skills/verify-todo/scripts/verify.mjs launch
//   node .cursor/skills/verify-todo/scripts/verify.mjs doctor
//   node .cursor/skills/verify-todo/scripts/verify.mjs drive <list|add|toggle|delete|filter|edit|count|clear|complete-all>
//   node .cursor/skills/verify-todo/scripts/verify.mjs cleanup
// Run it from the repository root. State lives in .verify/ (gitignored).

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'

const ROOT = process.cwd()
const VERIFY_DIR = path.join(ROOT, '.verify')
const STATE_FILE = path.join(VERIFY_DIR, 'state.json')
const LOG_DIR = path.join(VERIFY_DIR, 'logs')
const ARTIFACT_DIR = path.join(VERIFY_DIR, 'artifacts')
const IS_WINDOWS = process.platform === 'win32'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function fail(message) {
  console.error(`FAIL: ${message}`)
  process.exit(1)
}

function readState() {
  return existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : null
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function killTree(pid) {
  if (!isAlive(pid)) return
  if (IS_WINDOWS) {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      // Already gone.
    }
  } else {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      // Already gone.
    }
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function waitFor(description, probe, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      if (await probe()) return
    } catch (error) {
      lastError = error
    }
    await sleep(1000)
  }
  throw new Error(`Timed out waiting for ${description}${lastError ? `: ${lastError.message}` : ''}`)
}

async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`)
  return response.json()
}

function startProcess(name, command, args, env) {
  mkdirSync(LOG_DIR, { recursive: true })
  const logPath = path.join(LOG_DIR, `${name}.log`)
  const fd = openSync(logPath, 'w')
  const child = spawn(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', fd, fd],
    detached: true,
    windowsHide: true,
  })
  child.unref()
  closeSync(fd)
  return { pid: child.pid, logPath }
}

async function launch() {
  const existing = readState()
  if (existing) {
    const live = [existing.backend.pid, existing.frontend.pid].some(isAlive)
    if (live) fail('A verification instance from this checkout is still running. Run cleanup first; never double-drive it.')
    rmSync(STATE_FILE)
  }

  if (!existsSync(path.join(ROOT, 'frontend', 'node_modules'))) {
    console.log('Installing frontend dependencies (npm ci)...')
    const [npm, npmArgs] = IS_WINDOWS ? ['cmd.exe', ['/d', '/c', 'npm', '--prefix', 'frontend', 'ci']] : ['npm', ['--prefix', 'frontend', 'ci']]
    execFileSync(npm, npmArgs, { stdio: 'inherit' })
  }

  const backendPort = await freePort()
  const frontendPort = await freePort()
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(2).toString('hex')}`

  // The Maven Wrapper is mvnw.cmd on Windows, which Node cannot spawn directly; cmd.exe runs it without a shell option.
  const mvnArgs = ['-B', '-f', 'backend/pom.xml', 'spring-boot:run', `-Dspring-boot.run.arguments=--server.port=${backendPort}`]
  const backend = IS_WINDOWS
    ? startProcess('backend', 'cmd.exe', ['/d', '/c', 'backend\\mvnw.cmd', ...mvnArgs], {})
    : startProcess('backend', path.join(ROOT, 'backend', 'mvnw'), mvnArgs, {})
  const frontend = startProcess(
    'frontend',
    process.execPath,
    ['frontend/node_modules/vite/bin/vite.js', 'frontend', '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'],
    { API_PORT: String(backendPort) },
  )

  const state = {
    runId,
    startedAt: new Date().toISOString(),
    backendPort,
    frontendPort,
    backend,
    frontend,
  }
  mkdirSync(VERIFY_DIR, { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2))

  try {
    await waitFor(
      'backend to answer GET /api/tasks with an empty list',
      async () => (await getJson(`http://127.0.0.1:${backendPort}/api/tasks`)).length === 0,
      180_000,
    )
    await waitFor(
      'frontend to proxy GET /api/tasks to our backend',
      async () => Array.isArray(await getJson(`http://127.0.0.1:${frontendPort}/api/tasks`)),
      60_000,
    )
  } catch (error) {
    killTree(backend.pid)
    killTree(frontend.pid)
    rmSync(STATE_FILE, { force: true })
    fail(`${error.message}. Logs: ${LOG_DIR}`)
  }

  console.log(`READY run=${runId}`)
  console.log(`  frontend http://127.0.0.1:${frontendPort}`)
  console.log(`  backend  http://127.0.0.1:${backendPort}`)
  console.log(`  logs     ${LOG_DIR}`)
}

async function doctor() {
  const state = readState()
  if (!state) fail('No instance. Run launch.')
  const problems = []

  for (const name of ['backend', 'frontend']) {
    if (!isAlive(state[name].pid)) problems.push(`${name} process ${state[name].pid} is not running`)
  }

  try {
    const page = await (await fetch(`http://127.0.0.1:${state.frontendPort}/`)).text()
    if (!page.includes('<title>Tareas</title>')) problems.push('frontend root does not serve the Tareas app')
  } catch (error) {
    problems.push(`frontend unreachable: ${error.message}`)
  }

  try {
    const viaFrontend = await getJson(`http://127.0.0.1:${state.frontendPort}/api/tasks`)
    const direct = await getJson(`http://127.0.0.1:${state.backendPort}/api/tasks`)
    if (!Array.isArray(viaFrontend) || JSON.stringify(viaFrontend) !== JSON.stringify(direct)) {
      problems.push('frontend proxy and backend disagree: the proxy targets a different backend')
    }
  } catch (error) {
    problems.push(`API unreachable: ${error.message}`)
  }

  let revision = 'unknown'
  try {
    revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim()
  } catch {
    // Not a git checkout.
  }

  console.log(`run=${state.runId} revision=${revision}`)
  console.log(`frontend http://127.0.0.1:${state.frontendPort} (pid ${state.frontend.pid})`)
  console.log(`backend  http://127.0.0.1:${state.backendPort} (pid ${state.backend.pid})`)
  if (problems.length > 0) {
    for (const problem of problems) console.error(`PROBLEM: ${problem}`)
    process.exit(1)
  }
  console.log('OK: instance is worth driving')
}

function loadPlaywright() {
  const require = createRequire(path.join(ROOT, 'frontend', 'package.json'))
  return require('playwright')
}

async function launchBrowser(playwright) {
  const attempts = [{}, { channel: 'chrome' }, { channel: 'msedge' }]
  for (const options of attempts) {
    try {
      return await playwright.chromium.launch(options)
    } catch {
      // Try the next browser.
    }
  }
  fail('No browser found. Run: npx --prefix frontend playwright install chromium')
}

const until = async (description, probe, timeoutMs = 10_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probe()) return
    await sleep(100)
  }
  assert.fail(`Timed out: ${description}`)
}

function createFeatures({ page, api, apiUrl, proof, consoleErrors }) {
  const seed = async (title) => {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
    assert.equal(response.status, 201, `seeding "${title}" failed`)
    return response.json()
  }
  const item = (title) => page.getByRole('listitem').filter({ hasText: title })

  return {
    async list() {
      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 0, 'list-empty: expected no items')
      assert.equal(await page.getByRole('alert').count(), 0, 'list-empty: expected no error')
      await proof('list-empty', 'list-empty')

      await seed('Quarterly plan')
      await seed('Grocery list')
      await page.reload()
      await item('Quarterly plan').waitFor()
      await item('Grocery list').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'list-populated: expected two items')
      assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0, 'list-populated: nothing is done yet')
      await proof('list-populated', 'list-populated')
      assert.deepEqual((await api()).map((t) => t.title), ['Quarterly plan', 'Grocery list'])
    },

    async add() {
      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()

      // Rejection: the API answers 400 for empty and blank titles. The 400 is expected here, so it is
      // removed from the failure list; any other error still fails the run.
      for (const [step, typed] of [['add-reject-empty', ''], ['add-reject-blank', '   ']]) {
        await page.getByRole('textbox', { name: 'Nueva tarea' }).fill(typed)
        await page.getByRole('button', { name: 'Añadir' }).click()
        await page.getByRole('alert').filter({ hasText: /^Escribe un título antes de añadir la tarea\.$/ }).waitFor()
        assert.equal(await page.getByRole('listitem').count(), 0, `${step}: no row may appear`)
        assert.deepEqual(await api(), [], `${step}: API must store nothing`)
        await proof(step, step)
        await sleep(300) // let the browser's own "Failed to load resource" console line arrive
        const expected = consoleErrors.filter((e) => e.startsWith('HTTP 400 POST') || /Failed to load resource.*400/.test(e))
        assert.ok(expected.some((e) => e.startsWith('HTTP 400 POST')), `${step}: expected the API to answer 400`)
        consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !expected.includes(e)))
      }

      // Save: surrounding spaces are typed on purpose; the API must trim them.
      await page.getByRole('textbox', { name: 'Nueva tarea' }).fill('  Release checklist  ')
      await page.getByRole('button', { name: 'Añadir' }).click()
      await item('Release checklist').waitFor()
      assert.equal(await page.getByRole('alert').count(), 0, 'add-save: the error must clear after a valid add')
      assert.equal(await page.getByRole('textbox', { name: 'Nueva tarea' }).inputValue(), '', 'add-clear: input must be emptied')
      await proof('add-save', 'add-save')

      const stored = await api()
      assert.equal(stored.length, 1)
      assert.equal(stored[0].title, 'Release checklist', 'add-trim: stored title must have no surrounding spaces')
      assert.equal(stored[0].done, false)

      await page.reload()
      await item('Release checklist').waitFor()
      await proof('add-persist', 'add-persist')
    },

    async toggle() {
      await seed('Toggle me')
      await page.goto('/')
      const checkbox = page.getByRole('checkbox', { name: 'Toggle me' })
      await checkbox.waitFor()
      assert.equal(await checkbox.isChecked(), false)

      await checkbox.click()
      await until('checkbox checked', () => checkbox.isChecked())
      await proof('toggle-done', 'toggle-done')
      assert.equal((await api())[0].done, true, 'toggle-done: API must report done=true')

      await page.reload()
      assert.equal(await page.getByRole('checkbox', { name: 'Toggle me' }).isChecked(), true, 'toggle-persist: still done after reload')

      await page.getByRole('checkbox', { name: 'Toggle me' }).click()
      await until('checkbox unchecked', async () => !(await page.getByRole('checkbox', { name: 'Toggle me' }).isChecked()))
      await proof('toggle-undo', 'toggle-undo')
      assert.equal((await api())[0].done, false, 'toggle-undo: API must report done=false')
    },

    async delete() {
      await seed('Delete me')
      await seed('Keep me')
      await page.goto('/')
      await item('Delete me').waitFor()
      await proof('delete-before', 'delete-before')

      await page.getByRole('button', { name: 'Borrar Delete me' }).click()
      await item('Delete me').waitFor({ state: 'detached' })
      await proof('delete-after', 'delete-after')
      assert.deepEqual((await api()).map((t) => t.title), ['Keep me'], 'delete-remove: API must keep only the other task')

      await page.reload()
      await item('Keep me').waitFor()
      assert.equal(await item('Delete me').count(), 0, 'delete-persist: stays deleted after reload')
    },

    async filter() {
      const openTask = await seed('Still open')
      const doneTask = await seed('Already done')
      assert.equal(openTask.done, false, 'filter: the first fixture starts open')
      const patched = await fetch(`${apiUrl}/${doneTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: true }),
      })
      assert.equal(patched.status, 200, 'filter: marking the second fixture done failed')

      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()
      await page.getByRole('group', { name: 'Filtrar tareas' }).waitFor()
      const pressed = (name) => page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')

      await item('Still open').waitFor()
      await item('Already done').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'filter-all: expected both tasks')
      assert.equal(await pressed('Todas'), 'true', 'filter-all: Todas is pressed')
      assert.equal(await pressed('Pendientes'), 'false', 'filter-all: Pendientes is not pressed')
      assert.equal(await pressed('Completadas'), 'false', 'filter-all: Completadas is not pressed')
      assert.equal(await page.getByRole('checkbox', { name: 'Still open' }).isChecked(), false)
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true)
      await proof('filter-all', 'filter-all')

      await page.getByRole('button', { name: 'Pendientes', exact: true }).click()
      await item('Already done').waitFor({ state: 'detached' })
      await item('Still open').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 1, 'filter-open: only the open task stays')
      assert.equal(await pressed('Pendientes'), 'true', 'filter-open: Pendientes is pressed')
      assert.equal(await pressed('Todas'), 'false', 'filter-open: Todas is not pressed')
      assert.equal(await pressed('Completadas'), 'false', 'filter-open: Completadas is not pressed')
      assert.equal(await page.getByRole('checkbox', { name: 'Still open' }).isChecked(), false)
      await proof('filter-open', 'filter-open')

      await page.getByRole('button', { name: 'Completadas', exact: true }).click()
      await item('Still open').waitFor({ state: 'detached' })
      await item('Already done').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 1, 'filter-done: only the done task stays')
      assert.equal(await pressed('Completadas'), 'true', 'filter-done: Completadas is pressed')
      assert.equal(await pressed('Todas'), 'false', 'filter-done: Todas is not pressed')
      assert.equal(await pressed('Pendientes'), 'false', 'filter-done: Pendientes is not pressed')
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true)
      await proof('filter-done', 'filter-done')

      await page.getByRole('button', { name: 'Todas', exact: true }).click()
      await item('Still open').waitFor()
      await item('Already done').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'filter-all-again: both tasks return')
      assert.equal(await pressed('Todas'), 'true', 'filter-all-again: Todas is pressed')
      assert.equal(await pressed('Pendientes'), 'false', 'filter-all-again: Pendientes is not pressed')
      assert.equal(await pressed('Completadas'), 'false', 'filter-all-again: Completadas is not pressed')
      await proof('filter-all-again', 'filter-all-again')

      assert.deepEqual(
        (await api()).map((task) => ({ title: task.title, done: task.done })),
        [
          { title: 'Still open', done: false },
          { title: 'Already done', done: true },
        ],
        'filter: the stored list stays unfiltered',
      )
    },

    async edit() {
      const created = await seed('Edit me')
      const other = await seed('Leave me')
      await page.goto('/')
      await item('Edit me').waitFor()
      await item('Leave me').waitFor()

      await page.getByRole('button', { name: 'Editar Edit me' }).click()
      const editor = page.getByRole('textbox', { name: 'Título de Edit me' })
      await editor.waitFor()
      assert.equal(await editor.inputValue(), 'Edit me', 'edit-cancel: the textbox starts with the current title')
      await editor.fill('Not this')
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
      await editor.waitFor({ state: 'detached' })
      await item('Edit me').waitFor()
      assert.equal(await item('Not this').count(), 0, 'edit-cancel: the discarded title is not listed')
      assert.deepEqual(
        (await api()).map((task) => ({ id: task.id, title: task.title, done: task.done, createdAt: task.createdAt })),
        [
          { id: created.id, title: 'Edit me', done: false, createdAt: created.createdAt },
          { id: other.id, title: 'Leave me', done: false, createdAt: other.createdAt },
        ],
        'edit-cancel: the API is unchanged',
      )
      await proof('edit-cancel', 'edit-cancel')

      // Rejection: the API answers 400 for empty and blank titles. The 400 is expected here, so it is
      // removed from the failure list; any other error still fails the run. The editor stays open.
      await page.getByRole('button', { name: 'Editar Edit me' }).click()
      for (const [step, typed] of [
        ['edit-reject-empty', ''],
        ['edit-reject-blank', '   '],
      ]) {
        const rejecting = page.getByRole('textbox', { name: 'Título de Edit me' })
        await rejecting.waitFor()
        await rejecting.fill(typed)
        const rejected = page.waitForResponse(
          (response) =>
            response.request().method() === 'PUT' && response.url().includes('/api/tasks/') && response.status() === 400,
        )
        await page.getByRole('button', { name: 'Guardar', exact: true }).click()
        await rejected
        await page.getByRole('alert').filter({ hasText: /^Escribe un título antes de guardar\.$/ }).waitFor()
        assert.equal(await rejecting.inputValue(), typed, `${step}: the typed title stays in the textbox`)
        assert.equal(await page.getByRole('button', { name: 'Editar Edit me' }).count(), 0, `${step}: the row stays in edit mode`)
        assert.equal(
          (await api()).find((task) => task.id === created.id)?.title,
          'Edit me',
          `${step}: API title must stay unchanged`,
        )
        await proof(step, step)
        await sleep(300) // let the browser's own "Failed to load resource" console line arrive
        const expected = consoleErrors.filter((entry) => entry.startsWith('HTTP 400 PUT') || /Failed to load resource.*400/.test(entry))
        assert.ok(expected.some((entry) => entry.startsWith('HTTP 400 PUT')), `${step}: expected the API to answer 400`)
        consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((entry) => !expected.includes(entry)))
      }

      const saving = page.getByRole('textbox', { name: 'Título de Edit me' })
      await saving.fill('  Revised title  ')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await item('Revised title').waitFor()
      await item('Leave me').waitFor()
      assert.equal(await page.getByRole('alert').count(), 0, 'edit-save: the error must clear after a valid save')
      assert.equal(await page.getByRole('textbox', { name: 'Título de Edit me' }).count(), 0, 'edit-save: the editor closes')
      await proof('edit-save', 'edit-save')

      const stored = await api()
      const edited = stored.find((task) => task.id === created.id)
      const untouched = stored.find((task) => task.id === other.id)
      assert.ok(edited, 'edit-save: the edited task is still stored')
      assert.equal(edited.title, 'Revised title', 'edit-save: stored title must have no surrounding spaces')
      assert.equal(edited.done, created.done, 'edit-save: done must not change')
      assert.equal(edited.createdAt, created.createdAt, 'edit-save: createdAt must not change')
      assert.equal(untouched?.title, 'Leave me', 'edit-save: the other task keeps its title')
      assert.equal(untouched?.done, other.done, 'edit-save: the other task keeps done')
      assert.equal(untouched?.createdAt, other.createdAt, 'edit-save: the other task keeps createdAt')

      await page.reload()
      await item('Revised title').waitFor()
      await item('Leave me').waitFor()
      assert.equal(await page.getByRole('checkbox', { name: 'Revised title' }).isChecked(), false, 'edit-persist: still open after reload')
      await proof('edit-persist', 'edit-persist')
    },

    async count() {
      const pending = (n) => page.getByRole('status').filter({ hasText: new RegExp(`^${n} por hacer$`) })

      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()
      await pending(0).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 0, 'count-empty: expected no items')
      assert.equal(await page.getByRole('alert').count(), 0, 'count-empty: expected no error')
      await proof('count-empty', 'count-empty')

      await page.getByRole('textbox', { name: 'Nueva tarea' }).fill('Count open')
      await page.getByRole('button', { name: 'Añadir' }).click()
      await item('Count open').waitFor()
      await pending(1).waitFor()
      await proof('count-add', 'count-add')
      assert.equal((await api()).filter((task) => !task.done).length, 1, 'count-add: API must store one open task')

      await page.getByRole('textbox', { name: 'Nueva tarea' }).fill('Count done')
      await page.getByRole('button', { name: 'Añadir' }).click()
      await item('Count done').waitFor()
      await pending(2).waitFor()

      await page.getByRole('checkbox', { name: 'Count done' }).click()
      await until('Count done checked', () => page.getByRole('checkbox', { name: 'Count done' }).isChecked())
      await pending(1).waitFor()
      await proof('count-toggle-done', 'count-toggle-done')
      assert.equal((await api()).find((task) => task.title === 'Count done')?.done, true, 'count-toggle-done: API must report done=true')

      await page.getByRole('checkbox', { name: 'Count done' }).click()
      await until('Count done unchecked', async () => !(await page.getByRole('checkbox', { name: 'Count done' }).isChecked()))
      await pending(2).waitFor()
      await proof('count-toggle-undo', 'count-toggle-undo')
      assert.equal((await api()).find((task) => task.title === 'Count done')?.done, false, 'count-toggle-undo: API must report done=false')

      await page.getByRole('checkbox', { name: 'Count done' }).click()
      await until('Count done checked again', () => page.getByRole('checkbox', { name: 'Count done' }).isChecked())
      await pending(1).waitFor()

      await page.getByRole('button', { name: 'Pendientes', exact: true }).click()
      await item('Count done').waitFor({ state: 'detached' })
      await pending(1).waitFor()
      await proof('count-filter-open', 'count-filter-open')

      await page.getByRole('button', { name: 'Completadas', exact: true }).click()
      await item('Count open').waitFor({ state: 'detached' })
      await item('Count done').waitFor()
      await pending(1).waitFor()
      await proof('count-filter-done', 'count-filter-done')

      await page.getByRole('button', { name: 'Todas', exact: true }).click()
      await item('Count open').waitFor()
      await item('Count done').waitFor()
      await pending(1).waitFor()
      await proof('count-filter-all', 'count-filter-all')

      await page.getByRole('button', { name: 'Borrar Count open' }).click()
      await item('Count open').waitFor({ state: 'detached' })
      await pending(0).waitFor()
      await proof('count-delete', 'count-delete')
      assert.deepEqual(
        (await api()).map((task) => ({ title: task.title, done: task.done })),
        [{ title: 'Count done', done: true }],
        'count-delete: API must keep only the done task',
      )

      await page.reload()
      await pending(0).waitFor()
      await item('Count done').waitFor()
      await proof('count-persist', 'count-persist')
    },

    async clear() {
      const pending = (n) => page.getByRole('status').filter({ hasText: new RegExp(`^${n} por hacer$`) })
      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()
      const clearButton = () => page.getByRole('button', { name: 'Borrar completadas', exact: true })
      await clearButton().waitFor()
      await pending(0).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 0, 'clear-empty: expected no items')
      assert.equal(await page.getByRole('alert').count(), 0, 'clear-empty: expected no error')
      await proof('clear-empty', 'clear-empty')

      const openTask = await seed('Keep open')
      const doneTask = await seed('Already done')
      assert.equal(openTask.done, false, 'clear: the first fixture starts open')
      const patched = await fetch(`${apiUrl}/${doneTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: true }),
      })
      assert.equal(patched.status, 200, 'clear: marking the second fixture done failed')

      await page.reload()
      await item('Keep open').waitFor()
      await item('Already done').waitFor()
      await clearButton().waitFor()
      await pending(1).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'clear-before: expected both tasks')
      assert.equal(await page.getByRole('checkbox', { name: 'Keep open' }).isChecked(), false)
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true)
      await proof('clear-before', 'clear-before')

      await clearButton().click()
      await item('Already done').waitFor({ state: 'detached' })
      await item('Keep open').waitFor()
      await pending(1).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 1, 'clear-remove: only the open task stays')
      assert.equal(await page.getByRole('checkbox', { name: 'Keep open' }).isChecked(), false)
      await proof('clear-after', 'clear-after')
      assert.deepEqual(
        (await api()).map((task) => ({ title: task.title, done: task.done })),
        [{ title: 'Keep open', done: false }],
        'clear-remove: API must keep only the open task',
      )

      await clearButton().waitFor()
      await pending(1).waitFor()
      assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0, 'clear-visible: nothing is done')
      await proof('clear-visible', 'clear-visible')

      await page.reload()
      await item('Keep open').waitFor()
      await clearButton().waitFor()
      await pending(1).waitFor()
      assert.equal(await item('Already done').count(), 0, 'clear-persist: completed task stays gone after reload')
      assert.equal(await page.getByRole('checkbox', { name: 'Keep open' }).isChecked(), false, 'clear-persist: open task stays open')
      await proof('clear-persist', 'clear-persist')
    },

    async 'complete-all'() {
      const pending = (n) => page.getByRole('status').filter({ hasText: new RegExp(`^${n} por hacer$`) })
      await page.goto('/')
      await page.getByRole('heading', { name: 'Tareas' }).waitFor()
      const completeButton = () => page.getByRole('button', { name: 'Completar todas', exact: true })
      await completeButton().waitFor()
      await pending(0).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 0, 'complete-all-empty: expected no items')
      assert.equal(await page.getByRole('alert').count(), 0, 'complete-all-empty: expected no error')
      await proof('complete-all-empty', 'complete-all-empty')

      const openTask = await seed('Still open')
      const doneTask = await seed('Already done')
      assert.equal(openTask.done, false, 'complete-all: the first fixture starts open')
      const patched = await fetch(`${apiUrl}/${doneTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: true }),
      })
      assert.equal(patched.status, 200, 'complete-all: marking the second fixture done failed')
      const doneBefore = (await api()).find((task) => task.id === doneTask.id)
      assert.ok(doneBefore, 'complete-all: the done fixture is stored')

      await page.reload()
      await item('Still open').waitFor()
      await item('Already done').waitFor()
      await completeButton().waitFor()
      await pending(1).waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'complete-all-before: expected both tasks')
      assert.equal(await page.getByRole('checkbox', { name: 'Still open' }).isChecked(), false)
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true)
      await proof('complete-all-before', 'complete-all-before')

      await page.getByRole('button', { name: 'Completadas', exact: true }).click()
      await item('Still open').waitFor({ state: 'detached' })
      await item('Already done').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 1, 'complete-all-filter: only the done task is listed')

      await completeButton().click()
      await pending(0).waitFor()
      await item('Still open').waitFor()
      await item('Already done').waitFor()
      assert.equal(await page.getByRole('listitem').count(), 2, 'complete-all-after: both tasks are listed as done')
      assert.equal(await page.getByRole('checkbox', { name: 'Still open' }).isChecked(), true)
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true)
      assert.equal(await page.getByRole('button', { name: 'Completadas', exact: true }).getAttribute('aria-pressed'), 'true')
      assert.equal(await page.getByRole('alert').count(), 0, 'complete-all-after: expected no error')
      await proof('complete-all-after', 'complete-all-after')

      const stored = await api()
      const completedOpen = stored.find((task) => task.id === openTask.id)
      const unchangedDone = stored.find((task) => task.id === doneTask.id)
      assert.ok(completedOpen, 'complete-all-after: the previously open task is still stored')
      assert.equal(completedOpen.title, 'Still open', 'complete-all-after: the previously open title stays')
      assert.equal(completedOpen.done, true, 'complete-all-after: the previously open task is done')
      assert.equal(completedOpen.createdAt, openTask.createdAt, 'complete-all-after: the previously open createdAt stays')
      assert.deepEqual(
        unchangedDone,
        doneBefore,
        'complete-all-after: the already-done task keeps id, title, done, and createdAt',
      )
      assert.equal(stored.filter((task) => !task.done).length, 0, 'complete-all-after: API must store no open tasks')

      await completeButton().waitFor()
      await pending(0).waitFor()
      await proof('complete-all-visible', 'complete-all-visible')

      await completeButton().click()
      await pending(0).waitFor()
      assert.equal(await page.getByRole('alert').count(), 0, 'complete-all-noop: expected no error')
      assert.deepEqual(await api(), stored, 'complete-all-noop: stored tasks stay unchanged')
      await proof('complete-all-noop', 'complete-all-noop')

      await page.reload()
      await item('Still open').waitFor()
      await item('Already done').waitFor()
      await completeButton().waitFor()
      await pending(0).waitFor()
      assert.equal(await page.getByRole('checkbox', { name: 'Still open' }).isChecked(), true, 'complete-all-persist: previously open task stays done')
      assert.equal(await page.getByRole('checkbox', { name: 'Already done' }).isChecked(), true, 'complete-all-persist: already-done task stays done')
      await proof('complete-all-persist', 'complete-all-persist')
    },
  }
}

async function drive(featureId) {
  const state = readState()
  if (!state) fail('No instance. Run launch.')
  const apiUrl = `http://127.0.0.1:${state.backendPort}/api/tasks`
  const api = () => getJson(apiUrl)

  const baseline = await api()
  if (baseline.length !== 0) fail(`Baseline is dirty (${baseline.length} tasks). Run cleanup and launch a fresh instance.`)

  const playwright = loadPlaywright()
  const browser = await launchBrowser(playwright)
  const context = await browser.newContext({ baseURL: `http://127.0.0.1:${state.frontendPort}`, viewport: { width: 900, height: 700 } })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
  page.on('pageerror', (error) => consoleErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) consoleErrors.push(`HTTP ${response.status()} ${response.request().method()} ${response.url()}`)
  })

  const outDir = path.join(ARTIFACT_DIR, state.runId, featureId)
  mkdirSync(outDir, { recursive: true })
  rmSync(path.join(outDir, 'FAILURE.png'), { force: true })

  const proof = async (step, name) => {
    writeFileSync(path.join(outDir, `${name}.aria.txt`), await page.locator('body').ariaSnapshot())
    await page.screenshot({ path: path.join(outDir, `${name}.png`) })
    writeFileSync(path.join(outDir, `${name}.api.json`), JSON.stringify(await api(), null, 2))
    console.log(`  proof ${featureId}/${step}`)
  }

  const features = createFeatures({ page, api, apiUrl, proof, consoleErrors })
  if (!features[featureId]) fail(`Unknown feature "${featureId}". Use one of: ${Object.keys(features).join(', ')}`)

  let failure
  try {
    await features[featureId]()
    assert.deepEqual(consoleErrors, [], 'browser console reported errors')
  } catch (error) {
    failure = error
    await page.screenshot({ path: path.join(outDir, 'FAILURE.png') }).catch(() => {})
  } finally {
    // Fixture cleanup: leave the baseline empty for the next feature. Proof artifacts stay.
    for (const task of await api().catch(() => [])) {
      await fetch(`${apiUrl}/${task.id}`, { method: 'DELETE' })
    }
    await browser.close()
  }

  if (failure) {
    console.error(`FAIL ${featureId}: ${failure.message}`)
    console.error(`  evidence ${outDir}`)
    process.exit(1)
  }
  console.log(`PASS ${featureId}`)
  console.log(`  evidence ${outDir}`)
}

function cleanup() {
  const state = readState()
  if (!state) {
    console.log('Nothing to clean up.')
    return
  }
  killTree(state.backend.pid)
  killTree(state.frontend.pid)
  rmSync(STATE_FILE, { force: true })
  console.log(`Stopped run ${state.runId}. Evidence kept in ${path.join(ARTIFACT_DIR, state.runId)} and logs in ${LOG_DIR}`)
}

const [command, argument] = process.argv.slice(2)
if (!existsSync(path.join(ROOT, 'backend', 'pom.xml'))) fail('Run this from the repository root.')

const commands = { launch, doctor, drive: () => drive(argument), cleanup }
if (!commands[command]) fail('Usage: verify.mjs <launch|doctor|drive <list|add|toggle|delete|filter|edit|count|clear|complete-all>|cleanup>')
await commands[command]()
