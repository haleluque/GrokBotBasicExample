import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Task } from './api'

const OPEN_COUNT_PATH = '/api/tasks?status=open&size=1'

function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers(extraHeaders)
  if (status !== 204 && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (Array.isArray(body) && status >= 200 && status < 300 && !headers.has('X-Total-Count')) {
    headers.set('X-Total-Count', String(body.length))
  }
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers }))
}

function openCountResponse(source: Task[]) {
  const open = source.filter((task) => !task.done)
  return jsonResponse(open.slice(0, 1), 200, { 'X-Total-Count': String(open.length) })
}

function isOpenCountRequest(path: string, init?: RequestInit) {
  return (init?.method ?? 'GET') === 'GET' && path === OPEN_COUNT_PATH
}

function callsFor(method: string) {
  return vi.mocked(fetch).mock.calls.filter((call) => ((call[1] as RequestInit | undefined)?.method ?? 'GET') === method)
}

async function findPendingStatus(count: number) {
  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent(new RegExp(`^${count} por hacer$`))
  })
  return screen.getByRole('status')
}

function pendingStatus(count: number) {
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent(new RegExp(`^${count} por hacer$`))
  return status
}

describe('App', () => {
  let tasks: Task[]

  beforeEach(() => {
    tasks = [{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = new URL(path, 'http://127.0.0.1')
        if (method === 'GET' && url.pathname === '/api/tasks') {
          const status = url.searchParams.get('status')
          const visible =
            status === 'open'
              ? tasks.filter((task) => !task.done)
              : status === 'done'
                ? tasks.filter((task) => task.done)
                : tasks
          const size = url.searchParams.get('size')
          const page = size ? visible.slice(0, Number(size)) : visible
          return jsonResponse(page, 200, { 'X-Total-Count': String(visible.length) })
        }
        if (method === 'POST') {
          const { title } = JSON.parse(init!.body as string)
          const created = {
            id: Math.max(0, ...tasks.map((task) => task.id)) + 1,
            title,
            done: false,
            createdAt: '2026-12-17T00:00:01Z',
          }
          tasks.push(created)
          return jsonResponse(created, 201)
        }
        if (method === 'PATCH' && url.pathname === '/api/tasks/pending') {
          for (let index = 0; index < tasks.length; index += 1) {
            if (!tasks[index].done) tasks[index] = { ...tasks[index], done: true }
          }
          return jsonResponse(null, 204)
        }
        if (method === 'PATCH') {
          const id = Number(url.pathname.split('/').pop())
          const { done } = JSON.parse(init!.body as string)
          const index = tasks.findIndex((task) => task.id === id)
          tasks[index] = { ...tasks[index], done }
          return jsonResponse(tasks[index])
        }
        if (method === 'DELETE' && url.pathname === '/api/tasks/completed') {
          for (let index = tasks.length - 1; index >= 0; index -= 1) {
            if (tasks[index].done) tasks.splice(index, 1)
          }
          return jsonResponse(null, 204)
        }
        if (method === 'DELETE') {
          const id = Number(url.pathname.split('/').pop())
          const index = tasks.findIndex((task) => task.id === id)
          if (index >= 0) tasks.splice(index, 1)
          return jsonResponse(null, 204)
        }
        if (method === 'PUT' && url.pathname.startsWith('/api/tasks/')) {
          const id = Number(url.pathname.split('/').pop())
          const { title } = JSON.parse(init!.body as string) as { title: string }
          if (title.trim() === '') return jsonResponse({}, 400)
          const index = tasks.findIndex((task) => task.id === id)
          if (index < 0) return jsonResponse({}, 404)
          tasks[index] = { ...tasks[index], title: title.trim() }
          return jsonResponse(tasks[index])
        }
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the tasks returned by the API', async () => {
    render(<App />)
    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
  })

  it('adds a task and clears the input', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByLabelText('Nueva tarea')).toHaveValue('')
  })

  it('marks a task as done', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('checkbox'))

    expect(await screen.findByRole('checkbox')).toBeChecked()
  })

  it('removes a task', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Borrar Escribir tests' }))

    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
  })

  it('shows an error when the API fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({}, 500)))
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('GET /api/tasks failed: 500')
  })

  it('shows a clear message when creating a task is rejected with 400', async () => {
    const user = userEvent.setup()
    let posts = 0
    const fetchMock = vi.fn((path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (method === 'GET') return jsonResponse(tasks)
      if (method === 'POST' && path === '/api/tasks') {
        posts += 1
        if (posts === 1) return jsonResponse({}, 400)
        const { title } = JSON.parse(init!.body as string)
        const created = { id: 2, title, done: false, createdAt: '2026-12-17T00:00:01Z' }
        tasks.push(created)
        return jsonResponse(created, 201)
      }
      throw new Error(`unexpected ${method} ${path}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    await screen.findByText('Escribir tests')

    const input = screen.getByLabelText('Nueva tarea')
    await user.type(input, 'Borrador')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Escribe un título antes de añadir la tarea\.$/)
    expect(input).toHaveValue('Borrador')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tasks',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ title: 'Borrador' }) }),
    )

    await user.clear(input)
    await user.type(input, 'Tarea válida')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Tarea válida')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the status when creating a task fails with 500', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'POST' && path === '/api/tasks') return jsonResponse({}, 500)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')

    const input = screen.getByLabelText('Nueva tarea')
    await user.type(input, 'Algo')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')
    expect(input).toHaveValue('Algo')
  })

  it('starts on Todas and loads every task', async () => {
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filtrar tareas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todas', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: false })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks', expect.anything())
    expect(vi.mocked(fetch).mock.calls.map((call) => call[0])).not.toContain('/api/tasks?status=all')
  })

  it('requests open and done tasks when the filter changes', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Pendientes' }))

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=open', expect.anything())
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todas', pressed: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: false })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todas', pressed: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: false })).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.map((call) => call[0])).not.toContain('/api/tasks?status=all')
  })

  it('shows a new open task and hides it once completed while Pendientes is active', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/tasks?status=open', expect.anything()))

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Revisar PR' }))

    await waitFor(() => expect(screen.queryByText('Revisar PR')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
  })

  it('hides a new task and drops an unmarked task while Completadas is active', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.getByText('Hecho')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))
    await waitFor(() => expect(screen.getByLabelText('Nueva tarea')).toHaveValue(''))

    expect(screen.queryByText('Revisar PR')).not.toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ title: 'Revisar PR' }) }),
    )

    await user.click(screen.getByRole('checkbox', { name: 'Hecho' }))

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.queryByText('Revisar PR')).not.toBeInTheDocument()
  })

  it('ignores an older filter response that arrives late', async () => {
    const user = userEvent.setup()
    let releaseOpen: (response: Response) => void = () => {}
    const openPending = new Promise<Response>((resolve) => {
      releaseOpen = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string) => {
        if (path === OPEN_COUNT_PATH) {
          return jsonResponse([{ id: 1, title: 'Abierta', done: false, createdAt: '2026-12-17T00:00:00Z' }], 200, {
            'X-Total-Count': '1',
          })
        }
        if (path === '/api/tasks?status=open') return openPending
        if (path === '/api/tasks?status=done') {
          return jsonResponse([{ id: 2, title: 'Cerrada', done: true, createdAt: '2026-12-17T00:00:01Z' }])
        }
        return jsonResponse([
          { id: 1, title: 'Abierta', done: false, createdAt: '2026-12-17T00:00:00Z' },
          { id: 2, title: 'Cerrada', done: true, createdAt: '2026-12-17T00:00:01Z' },
        ])
      }),
    )

    render(<App />)
    expect(await screen.findByText('Abierta')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    expect(await screen.findByText('Cerrada')).toBeInTheDocument()
    expect(screen.queryByText('Abierta')).not.toBeInTheDocument()

    await act(async () => {
      releaseOpen(
        new Response(JSON.stringify([{ id: 1, title: 'Abierta', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })

    expect(screen.queryByText('Abierta')).not.toBeInTheDocument()
    expect(screen.getByText('Cerrada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
  })

  it('keeps a task added while an older filter request is still open', async () => {
    const user = userEvent.setup()
    let releaseStale: (response: Response) => void = () => {}
    let openCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          return openCountResponse([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' },
          ])
        }
        if (method === 'GET' && path === '/api/tasks') {
          return jsonResponse([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }])
        }
        if (method === 'GET' && path === '/api/tasks?status=open') {
          openCalls += 1
          if (openCalls === 1) {
            return new Promise<Response>((resolve) => {
              releaseStale = resolve
            })
          }
          return jsonResponse([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' },
          ])
        }
        if (method === 'POST') {
          return jsonResponse({ id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' }, 201)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()

    await act(async () => {
      releaseStale(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
        }),
      )
    })

    expect(screen.getByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
  })

  it('reloads the active filter when a toggle finishes after the filter changed', async () => {
    const user = userEvent.setup()
    let releasePatch: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(stored)
        if (method === 'GET' && path === '/api/tasks?status=done') return jsonResponse(stored.filter((task) => task.done))
        if (method === 'GET' && path === '/api/tasks?status=open') return jsonResponse(stored.filter((task) => !task.done))
        if (method === 'PATCH') {
          return new Promise<Response>((resolve) => {
            releasePatch = () => {
              stored[0] = { ...stored[0], done: true }
              resolve(new Response(JSON.stringify(stored[0]), { status: 200 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('checkbox', { name: 'Escribir tests' }))
    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    expect(await screen.findByText('Hecho')).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()

    await act(async () => {
      releasePatch()
    })

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
  })

  it('keeps a mutation error when an older list load succeeds', async () => {
    const user = userEvent.setup()
    let releaseList: (response: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(tasks)
        if (method === 'GET' && path === '/api/tasks') {
          return new Promise<Response>((resolve) => {
            releaseList = resolve
          })
        }
        if (method === 'POST') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('500')

    await act(async () => {
      releaseList(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
        }),
      )
    })

    expect(screen.getByRole('alert')).toHaveTextContent('500')
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
  })

  it('keeps a mutation error when an older list load fails', async () => {
    const user = userEvent.setup()
    let releaseList: (response: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(tasks)
        if (method === 'GET' && path === '/api/tasks') {
          return new Promise<Response>((resolve) => {
            releaseList = resolve
          })
        }
        if (method === 'POST') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')

    await act(async () => {
      releaseList(new Response('nope', { status: 503 }))
    })

    expect(screen.getByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')
  })

  it('shows the active filter when a later reload fails', async () => {
    const user = userEvent.setup()
    let releaseOpen: (response: Response) => void = () => {}
    let openCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          return openCountResponse([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
          ])
        }
        if (method === 'GET' && path === '/api/tasks') {
          return jsonResponse([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
          ])
        }
        if (method === 'GET' && path === '/api/tasks?status=open') {
          openCalls += 1
          if (openCalls === 1) {
            return new Promise<Response>((resolve) => {
              releaseOpen = resolve
            })
          }
          return jsonResponse({}, 500)
        }
        if (method === 'PATCH') {
          return jsonResponse({ id: 1, title: 'Escribir tests', done: true, createdAt: '2026-12-17T00:00:00Z' })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await user.click(screen.getByRole('checkbox', { name: 'Escribir tests' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('GET /api/tasks?status=open failed: 500')

    await act(async () => {
      releaseOpen(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
        }),
      )
    })

    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('GET /api/tasks?status=open failed: 500')
  })

  it('saves a trimmed title and leaves the other row intact', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Otra', done: false, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    expect(editor).toHaveValue('Escribir tests')
    await user.clear(editor)
    await user.type(editor, '  Revisar PR  ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Revisar PR' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar Revisar PR' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Revisar PR' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Otra' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar Otra' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Otra' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: '  Revisar PR  ' }) }),
    )
  })

  it('sends PUT when saving the same title', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('button', { name: 'Editar Escribir tests' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Escribir tests' }) }),
    )
    expect(callsFor('PUT')).toHaveLength(1)
  })

  it('saves the title when Enter is pressed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Por teclado{Enter}')

    expect(await screen.findByText('Por teclado')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Por teclado' }) }),
    )
    expect(callsFor('PUT')).toHaveLength(1)
  })

  it('cancels the edit on Escape without calling PUT', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.type(editor, ' no')
    await user.keyboard('{Escape}')

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.queryByText('Escribir tests no')).not.toBeInTheDocument()
    expect(callsFor('PUT')).toHaveLength(0)
  })

  it('does not save or cancel when the title field loses focus', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.type(editor, ' no')
    await user.click(screen.getByLabelText('Nueva tarea'))

    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Escribir tests no')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests no')).not.toBeInTheDocument()
    expect(callsFor('PUT')).toHaveLength(0)
  })

  it('keeps the typed title and the editor when a blank save is rejected', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, '   ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Escribe un título antes de guardar\.$/)
    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('   ')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Escribir tests' })).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: '   ' }) }),
    )
  })

  it('shows the method, path and status when saving a title fails with 404', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') return jsonResponse({}, 404)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Fantasma')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('PUT /api/tasks/1 failed: 404')
    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Fantasma')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  })

  it('shows the method, path and status when saving a title fails with another HTTP error', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') return jsonResponse({}, 500)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('PUT /api/tasks/1 failed: 500')
    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Algo')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  })

  it('keeps a renamed open task visible while Pendientes is active', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Sigue pendiente')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Sigue pendiente')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sigue pendiente' })).not.toBeChecked()
    expect(callsFor('PATCH')).toHaveLength(0)
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Sigue pendiente' }) }),
    )
  })

  it('keeps a renamed done task visible while Completadas is active', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Editar Hecho' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Hecho' })
    await user.clear(editor)
    await user.type(editor, 'Sigue hecha')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Sigue hecha')).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sigue hecha' })).toBeChecked()
    expect(callsFor('PATCH')).toHaveLength(0)
  })

  it('adds a task while another row stays in edit mode', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Borrador')
    await user.type(screen.getByLabelText('Nueva tarea'), 'Desde el alta')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Desde el alta')).toBeInTheDocument()
    expect(screen.getByLabelText('Nueva tarea')).toHaveValue('')
    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Borrador')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(callsFor('PUT')).toHaveLength(0)
    expect(callsFor('POST')).toHaveLength(1)
  })

  it('does not send a second PUT while a title save is in flight and keeps the newer draft', async () => {
    const user = userEvent.setup()
    let releaseFirst: () => void = () => {}
    let puts = 0
    let current: Task = { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse([current])
        if (method === 'PUT') {
          puts += 1
          const { title } = JSON.parse(init!.body as string) as { title: string }
          if (puts === 1) {
            return new Promise<Response>((resolve) => {
              releaseFirst = () => {
                current = { ...current, title }
                resolve(new Response(JSON.stringify(current), { status: 200 }))
              }
            })
          }
          current = { ...current, title }
          return jsonResponse(current)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Primero')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await user.type(editor, ' y más')
    await user.keyboard('{Enter}')
    expect(puts).toBe(1)

    await act(async () => {
      releaseFirst()
    })

    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Primero y más')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(callsFor('PUT')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Primero y más')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(callsFor('PUT')).toEqual([
      ['/api/tasks/1', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Primero' }) })],
      ['/api/tasks/1', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Primero y más' }) })],
    ])
  })

  it('does not apply a title save that finishes after the user cancels', async () => {
    const user = userEvent.setup()
    let stale = false
    let releasePut: () => void = () => {}
    const original: Task = { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse([stale ? { ...original, title: 'Nuevo' } : original])
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => {
              stale = true
              resolve(new Response(JSON.stringify({ ...original, title: 'Nuevo' }), { status: 200 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Nuevo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()

    await act(async () => {
      releasePut()
    })

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Escribir tests' })).toBeInTheDocument()
  })

  it('keeps a newer edit open when an older save reload arrives late', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          return openCountResponse([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }])
        }
        if (method === 'GET') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }])
        }
        if (method === 'PUT') {
          return jsonResponse({ id: 1, title: 'Primero', done: false, createdAt: '2026-12-17T00:00:00Z' })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Primero')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('button', { name: 'Editar Primero' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Escribir tests' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar Primero' }))
    const again = screen.getByRole('textbox', { name: 'Título de Primero' })
    expect(again).toHaveValue('Primero')
    await user.type(again, ' extra')

    await act(async () => {
      releaseReload(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
        }),
      )
    })

    expect(screen.getByRole('textbox', { name: 'Título de Primero' })).toHaveValue('Primero extra')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()
  })

  it('reloads the active filter when a title save finishes after the filter changed', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(stored)
        if (method === 'GET' && path === '/api/tasks?status=open') return jsonResponse(stored.filter((task) => !task.done))
        if (method === 'GET' && path === '/api/tasks?status=done') return jsonResponse(stored.filter((task) => task.done))
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => {
              const { title } = JSON.parse(init!.body as string) as { title: string }
              stored[0] = { ...stored[0], title }
              resolve(new Response(JSON.stringify(stored[0]), { status: 200 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Renombrada')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())

    await act(async () => {
      releasePut()
    })

    expect(await screen.findByText('Renombrada')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Renombrada' })).not.toBeChecked()
  })

  it('keeps a later error when an older title save completes', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => {
              const { title } = JSON.parse(init!.body as string) as { title: string }
              tasks[0] = { ...tasks[0], title }
              resolve(new Response(JSON.stringify(tasks[0]), { status: 200 }))
            }
          })
        }
        if (method === 'POST') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Nuevo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.type(screen.getByLabelText('Nueva tarea'), 'Otra')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')

    await act(async () => {
      releasePut()
    })

    expect(await screen.findByText('Nuevo')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
  })

  it('shows the saved title before the list reload finishes', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          return openCountResponse([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }])
        }
        if (method === 'GET') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }])
        }
        if (method === 'PUT') {
          return jsonResponse({ id: 1, title: 'Primero', done: false, createdAt: '2026-12-17T00:00:00Z' })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Primero')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('button', { name: 'Editar Primero' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Primero' })).not.toBeChecked()
    expect(gets).toBe(2)

    await act(async () => {
      releaseReload(new Response('nope', { status: 500 }))
    })

    expect(screen.getByRole('button', { name: 'Editar Primero' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('GET /api/tasks failed: 500')
  })

  it('keeps another row in edit mode when a pending save finishes', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(stored)
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => {
              const { title } = JSON.parse(init!.body as string) as { title: string }
              stored[0] = { ...stored[0], title }
              resolve(new Response(JSON.stringify(stored[0]), { status: 200 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Renombrada')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))

    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')

    await act(async () => {
      releasePut()
    })

    expect(await screen.findByText('Renombrada')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a pending save error after the editor moves to another row', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    tasks.push({ id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' })
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => resolve(new Response('missing', { status: 404 }))
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))

    await act(async () => {
      releasePut()
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('PUT /api/tasks/1 failed: 404')
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
  })

  it('cancels with Escape when the title field is not focused', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))

    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    expect(editor).not.toHaveFocus()
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Escribir tests' })).toBeInTheDocument()
    expect(callsFor('PUT')).toHaveLength(0)
  })

  it('clears the blank-title alert when the edit is cancelled', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, '   ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Escribe un título antes de guardar\.$/)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
  })

  it('clears the blank-title alert when Escape cancels the edit', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Escribe un título antes de guardar\.$/)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Escribir tests' })).toBeInTheDocument()
  })

  it('keeps a non-validation save error when the editor is cancelled', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('PUT /api/tasks/1 failed: 500')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('alert')).toHaveTextContent('PUT /api/tasks/1 failed: 500')
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Título de Escribir tests' })).not.toBeInTheDocument()
  })

  it('ignores a cancelled title save that finishes after another row is opened', async () => {
    const user = userEvent.setup()
    let releasePut: (response: Response) => void = () => {}
    tasks.push({ id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' })
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = resolve
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Nuevo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))

    await act(async () => {
      releasePut(new Response(JSON.stringify({ id: 1, title: 'Nuevo', done: false, createdAt: '2026-12-17T00:00:00Z' }), { status: 200 }))
    })

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('hides a cancelled title save error after another row is opened', async () => {
    const user = userEvent.setup()
    let releasePut: (response: Response) => void = () => {}
    tasks.push({ id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' })
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = resolve
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))

    await act(async () => {
      releasePut(new Response('missing', { status: 404 }))
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')
  })

  it('keeps a newer completion when a late title save returns the previous done', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET') {
          gets += 1
          if (gets === 3) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse(stored.map((task) => ({ ...task })))
        }
        if (method === 'PATCH') {
          stored[0] = { ...stored[0], done: true }
          return jsonResponse(stored[0])
        }
        if (method === 'PUT') {
          return new Promise<Response>((resolve) => {
            releasePut = () => {
              const { title } = JSON.parse(init!.body as string) as { title: string }
              resolve(
                new Response(
                  JSON.stringify({ id: 1, title: title.trim(), done: false, createdAt: '2026-12-17T00:00:00Z' }),
                  { status: 200 },
                ),
              )
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Renombrada')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))
    await user.click(screen.getByRole('checkbox', { name: 'Escribir tests' }))

    expect(await screen.findByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()

    await act(async () => {
      releasePut()
    })

    expect(screen.getByRole('checkbox', { name: 'Renombrada' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')

    await act(async () => {
      releaseReload(
        new Response(
          JSON.stringify([
            { id: 1, title: 'Renombrada', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' },
          ]),
          { status: 200 },
        ),
      )
    })

    expect(screen.getByRole('checkbox', { name: 'Renombrada' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Título de Segunda' })).toHaveValue('Segunda')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps Guardar disabled when reopening a row whose save is still in flight', async () => {
    const user = userEvent.setup()
    let releasePut: () => void = () => {}
    let puts = 0
    let current: Task = { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }
    const second: Task = { id: 2, title: 'Segunda', done: false, createdAt: '2026-12-17T00:00:02Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method === 'GET') return jsonResponse([current, second])
        if (method === 'PUT') {
          puts += 1
          const { title } = JSON.parse(init!.body as string) as { title: string }
          if (puts === 1) {
            return new Promise<Response>((resolve) => {
              releasePut = () => {
                current = { ...current, title }
                resolve(new Response(JSON.stringify(current), { status: 200 }))
              }
            })
          }
          current = { ...current, title }
          return jsonResponse(current)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Segunda')
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Primero')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(screen.getByRole('button', { name: 'Editar Segunda' }))
    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))

    const reopened = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await user.type(reopened, ' y más')
    await user.keyboard('{Enter}')
    expect(puts).toBe(1)

    await act(async () => {
      releasePut()
    })

    expect(screen.getByRole('textbox', { name: 'Título de Escribir tests' })).toHaveValue('Escribir tests y más')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Escribir tests y más')).toBeInTheDocument()
    expect(puts).toBe(2)
    expect(callsFor('PUT')[1]?.[1]).toEqual(
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ title: 'Escribir tests y más' }) }),
    )
  })

  it('shows the open-task count from X-Total-Count on first load', async () => {
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)

    expect(await findPendingStatus(1)).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(OPEN_COUNT_PATH, expect.anything())
  })

  it('shows 0 por hacer when every task is done', async () => {
    tasks = [{ id: 1, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:00Z' }]
    render(<App />)

    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('refreshes the open-task count after add, toggle, delete and title save', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await findPendingStatus(2)).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Revisar PR' }))
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Revisar PR' }))
    expect(await findPendingStatus(2)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar Revisar PR' }))
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar Escribir tests' }))
    const editor = screen.getByRole('textbox', { name: 'Título de Escribir tests' })
    await user.clear(editor)
    await user.type(editor, 'Seguir tests')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Seguir tests')).toBeInTheDocument()
    pendingStatus(1)
    expect(vi.mocked(fetch).mock.calls.filter((call) => call[0] === OPEN_COUNT_PATH).length).toBeGreaterThan(4)
  })

  it('keeps the open-task count independent of the active filter', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    pendingStatus(1)

    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    pendingStatus(1)

    await user.click(screen.getByRole('button', { name: 'Todas' }))
    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    pendingStatus(1)
  })

  it('ignores a late open-count response that arrives after a newer one', async () => {
    const user = userEvent.setup()
    let releaseStale: (response: Response) => void = () => {}
    let countCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          countCalls += 1
          if (countCalls === 1) {
            return new Promise<Response>((resolve) => {
              releaseStale = resolve
            })
          }
          return jsonResponse([{ id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' }], 200, {
            'X-Total-Count': '2',
          })
        }
        if (method === 'GET' && path === '/api/tasks') {
          return jsonResponse(
            countCalls > 1
              ? [
                  { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
                  { id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' },
                ]
              : [{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }],
          )
        }
        if (method === 'POST') {
          return jsonResponse({ id: 2, title: 'Revisar PR', done: false, createdAt: '2026-12-17T00:00:01Z' }, 201)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Escribir tests')
    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await findPendingStatus(2)).toBeInTheDocument()

    await act(async () => {
      releaseStale(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '1' },
        }),
      )
    })

    pendingStatus(2)
    expect(screen.getByRole('status')).not.toHaveTextContent(/^1 por hacer$/)
  })

  it('keeps the previous open-task count when the count request fails', async () => {
    const user = userEvent.setup()
    let failCount = false
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) {
          if (failCount) return jsonResponse({}, 503)
          return openCountResponse(tasks)
        }
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(tasks)
        if (method === 'POST') {
          const { title } = JSON.parse(init!.body as string)
          const created = { id: 2, title, done: false, createdAt: '2026-12-17T00:00:01Z' }
          tasks.push(created)
          return jsonResponse(created, 201)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    expect(await findPendingStatus(1)).toBeInTheDocument()

    failCount = true
    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^GET \/api\/tasks\?status=open&size=1 failed: 503$/)
    pendingStatus(1)
    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
  })

  it('shows Borrar completadas with an empty list and does not ask for confirmation', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    tasks = []
    render(<App />)

    expect(await screen.findByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    expect(await findPendingStatus(0)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/tasks/completed', expect.objectContaining({ method: 'DELETE' })),
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    pendingStatus(0)
    confirm.mockRestore()
  })

  it('keeps Borrar completadas visible when every task is still open', async () => {
    render(<App />)
    await screen.findByText('Escribir tests')

    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).not.toBeChecked()
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('clears completed tasks, keeps open ones, and reloads the active filter', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    expect(await findPendingStatus(1)).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todas', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledWith('/api/tasks/completed', expect.objectContaining({ method: 'DELETE' }))
    expect(callsFor('DELETE')).toEqual([['/api/tasks/completed', expect.objectContaining({ method: 'DELETE' })]])
    expect(fetch).toHaveBeenCalledWith('/api/tasks', expect.anything())
    expect(await findPendingStatus(1)).toBeInTheDocument()
    confirm.mockRestore()
  })

  it('reloads Pendientes after clearing completed tasks', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/tasks/completed', expect.objectContaining({ method: 'DELETE' })),
    )
    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=open', expect.anything())
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('reloads Completadas after clearing completed tasks', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.getByText('Hecho')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks/completed', expect.objectContaining({ method: 'DELETE' }))
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('shows the exact alert when clearing completed tasks fails', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(tasks)
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'DELETE' && path === '/api/tasks/completed') return jsonResponse({}, 500)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^DELETE \/api\/tasks\/completed failed: 500$/)
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    pendingStatus(1)
  })

  it('refreshes the open-task count after clearing completed tasks', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    expect(await findPendingStatus(1)).toBeInTheDocument()
    const countCallsBefore = vi.mocked(fetch).mock.calls.filter((call) => call[0] === OPEN_COUNT_PATH).length

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(await findPendingStatus(1)).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.filter((call) => call[0] === OPEN_COUNT_PATH).length).toBeGreaterThan(
      countCallsBefore,
    )
  })

  it('keeps the previous open-task count when clearing completed tasks fails', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(tasks)
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(tasks)
        if (method === 'DELETE' && path === '/api/tasks/completed') return jsonResponse({}, 503)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Hecho')
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^DELETE \/api\/tasks\/completed failed: 503$/)
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    pendingStatus(1)
  })

  it('reloads the active filter when clearing completed tasks finishes after the filter changed', async () => {
    const user = userEvent.setup()
    let releaseClear: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(stored.map((task) => ({ ...task })))
        if (method === 'GET' && path === '/api/tasks?status=done') {
          return jsonResponse(stored.filter((task) => task.done).map((task) => ({ ...task })))
        }
        if (method === 'GET' && path === '/api/tasks?status=open') {
          return jsonResponse(stored.filter((task) => !task.done).map((task) => ({ ...task })))
        }
        if (method === 'DELETE' && path === '/api/tasks/completed') {
          return new Promise<Response>((resolve) => {
            releaseClear = () => {
              for (let index = stored.length - 1; index >= 0; index -= 1) {
                if (stored[index].done) stored.splice(index, 1)
              }
              resolve(new Response(null, { status: 204 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))
    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    expect(await screen.findByText('Hecho')).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()

    await act(async () => {
      releaseClear()
    })

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('ignores a late clear reload after the user adds a task', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse(stored.map((task) => ({ ...task })))
        }
        if (method === 'DELETE' && path === '/api/tasks/completed') {
          for (let index = stored.length - 1; index >= 0; index -= 1) {
            if (stored[index].done) stored.splice(index, 1)
          }
          return jsonResponse(null, 204)
        }
        if (method === 'POST') {
          const { title } = JSON.parse(init!.body as string)
          const created = { id: 3, title, done: false, createdAt: '2026-12-17T00:00:03Z' }
          stored.push(created)
          return jsonResponse(created, 201)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))
    await waitFor(() => expect(gets).toBe(2))

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()

    await act(async () => {
      releaseReload(
        new Response(JSON.stringify([{ id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' }]), {
          status: 200,
        }),
      )
    })

    expect(screen.getByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(await findPendingStatus(2)).toBeInTheDocument()
  })

  it('ignores a late clear reload that still lists a completed task', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse(stored.map((task) => ({ ...task })))
        }
        if (method === 'GET' && path === '/api/tasks?status=open') {
          return jsonResponse(stored.filter((task) => !task.done).map((task) => ({ ...task })))
        }
        if (method === 'DELETE' && path === '/api/tasks/completed') {
          for (let index = stored.length - 1; index >= 0; index -= 1) {
            if (stored[index].done) stored.splice(index, 1)
          }
          return jsonResponse(null, 204)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))
    await waitFor(() => expect(gets).toBe(2))
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()

    await act(async () => {
      releaseReload(
        new Response(
          JSON.stringify([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
          ]),
          { status: 200 },
        ),
      )
    })

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('keeps a later mutation error when a late clear finishes', async () => {
    const user = userEvent.setup()
    let releaseClear: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET') return jsonResponse(stored.map((task) => ({ ...task })))
        if (method === 'DELETE' && path === '/api/tasks/completed') {
          return new Promise<Response>((resolve) => {
            releaseClear = () => {
              for (let index = stored.length - 1; index >= 0; index -= 1) {
                if (stored[index].done) stored.splice(index, 1)
              }
              resolve(new Response(null, { status: 204 }))
            }
          })
        }
        if (method === 'POST') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Borrar completadas' }))
    await user.type(screen.getByLabelText('Nueva tarea'), 'Otra')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')

    await act(async () => {
      releaseClear()
    })

    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')
  })

  it('shows Completar todas with an empty list and does not ask for confirmation', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    tasks = []
    render(<App />)

    expect(await screen.findByRole('button', { name: 'Completar todas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar completadas' })).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    expect(await findPendingStatus(0)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/tasks/pending',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) }),
      ),
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Completar todas' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    pendingStatus(0)
    confirm.mockRestore()
  })

  it('keeps Completar todas visible when every task is already done', async () => {
    tasks = [{ id: 1, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:00Z' }]
    render(<App />)
    await screen.findByText('Hecho')

    expect(screen.getByRole('button', { name: 'Completar todas' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Hecho' })).toBeChecked()
    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('completes every pending task even with an active filter and leaves done tasks unchanged', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    const alreadyDone = { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' }
    tasks.push(alreadyDone)
    render(<App />)
    await screen.findByText('Hecho')
    expect(await findPendingStatus(1)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.getByText('Hecho')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Hecho' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledWith(
      '/api/tasks/pending',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) }),
    )
    expect(callsFor('PATCH')).toEqual([
      ['/api/tasks/pending', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) })],
    ])
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(await findPendingStatus(0)).toBeInTheDocument()
    expect(tasks.find((task) => task.id === 2)).toEqual(alreadyDone)
    confirm.mockRestore()
  })

  it('reloads Pendientes after completing every pending task', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Pendientes' }))
    await waitFor(() => expect(screen.queryByText('Hecho')).not.toBeInTheDocument())
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes', pressed: true })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=open', expect.anything())
    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('reloads Completadas after completing every pending task', async () => {
    const user = userEvent.setup()
    tasks.push({ id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' })
    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completadas' }))
    await waitFor(() => expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument())
    expect(screen.getByText('Hecho')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Hecho' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('changes nothing and shows no error when Completar todas runs with no pending tasks', async () => {
    const user = userEvent.setup()
    const alreadyDone = { id: 1, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:00Z' }
    tasks = [alreadyDone]
    render(<App />)
    await screen.findByText('Hecho')
    expect(await findPendingStatus(0)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/tasks/pending',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) }),
      ),
    )
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Hecho' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completar todas' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    pendingStatus(0)
    expect(tasks[0]).toEqual(alreadyDone)
  })

  it('shows the exact alert when completing pending tasks fails', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(tasks)
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'PATCH' && path === '/api/tasks/pending') return jsonResponse({}, 500)
        throw new Error(`unexpected ${method} ${path}`)
      }),
    )
    render(<App />)
    await screen.findByText('Escribir tests')
    expect(await findPendingStatus(1)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Completar todas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^PATCH \/api\/tasks\/pending failed: 500$/)
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Completar todas' })).toBeInTheDocument()
    pendingStatus(1)
  })

  it('reloads the active filter when completing pending tasks finishes after the filter changed', async () => {
    const user = userEvent.setup()
    let releaseComplete: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') return jsonResponse(stored.map((task) => ({ ...task })))
        if (method === 'GET' && path === '/api/tasks?status=done') {
          return jsonResponse(stored.filter((task) => task.done).map((task) => ({ ...task })))
        }
        if (method === 'GET' && path === '/api/tasks?status=open') {
          return jsonResponse(stored.filter((task) => !task.done).map((task) => ({ ...task })))
        }
        if (method === 'PATCH' && path === '/api/tasks/pending') {
          return new Promise<Response>((resolve) => {
            releaseComplete = () => {
              for (let index = 0; index < stored.length; index += 1) {
                if (!stored[index].done) stored[index] = { ...stored[index], done: true }
              }
              resolve(new Response(null, { status: 204 }))
            }
          })
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completar todas' }))
    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    expect(await screen.findByText('Hecho')).toBeInTheDocument()
    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()

    await act(async () => {
      releaseComplete()
    })

    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/tasks?status=done', expect.anything())
    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('ignores a late complete-all reload after the user adds a task', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse(stored.map((task) => ({ ...task })))
        }
        if (method === 'PATCH' && path === '/api/tasks/pending') {
          for (let index = 0; index < stored.length; index += 1) {
            if (!stored[index].done) stored[index] = { ...stored[index], done: true }
          }
          return jsonResponse(null, 204)
        }
        if (method === 'POST') {
          const { title } = JSON.parse(init!.body as string)
          const created = { id: 3, title, done: false, createdAt: '2026-12-17T00:00:03Z' }
          stored.push(created)
          return jsonResponse(created, 201)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completar todas' }))
    await waitFor(() => expect(gets).toBe(2))

    await user.type(screen.getByLabelText('Nueva tarea'), 'Revisar PR')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Hecho' })).toBeChecked()

    await act(async () => {
      releaseReload(
        new Response(
          JSON.stringify([
            { id: 1, title: 'Escribir tests', done: true, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
          ]),
          { status: 200 },
        ),
      )
    })

    expect(screen.getByText('Revisar PR')).toBeInTheDocument()
    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(await findPendingStatus(1)).toBeInTheDocument()
  })

  it('ignores a late complete-all reload that still lists a pending task', async () => {
    const user = userEvent.setup()
    let releaseReload: (response: Response) => void = () => {}
    let gets = 0
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET' && path === '/api/tasks') {
          gets += 1
          if (gets === 2) {
            return new Promise<Response>((resolve) => {
              releaseReload = resolve
            })
          }
          return jsonResponse(stored.map((task) => ({ ...task })))
        }
        if (method === 'GET' && path === '/api/tasks?status=done') {
          return jsonResponse(stored.filter((task) => task.done).map((task) => ({ ...task })))
        }
        if (method === 'PATCH' && path === '/api/tasks/pending') {
          for (let index = 0; index < stored.length; index += 1) {
            if (!stored[index].done) stored[index] = { ...stored[index], done: true }
          }
          return jsonResponse(null, 204)
        }
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completar todas' }))
    await waitFor(() => expect(gets).toBe(2))
    await user.click(screen.getByRole('button', { name: 'Completadas' }))

    expect(await screen.findByText('Hecho')).toBeInTheDocument()
    expect(await screen.findByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()

    await act(async () => {
      releaseReload(
        new Response(
          JSON.stringify([
            { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
            { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
          ]),
          { status: 200 },
        ),
      )
    })

    expect(screen.getByText('Escribir tests')).toBeInTheDocument()
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Completadas', pressed: true })).toBeInTheDocument()
    expect(await findPendingStatus(0)).toBeInTheDocument()
  })

  it('keeps a later mutation error when a late complete-all finishes', async () => {
    const user = userEvent.setup()
    let releaseComplete: () => void = () => {}
    const stored: Task[] = [
      { id: 1, title: 'Escribir tests', done: false, createdAt: '2026-12-17T00:00:00Z' },
      { id: 2, title: 'Hecho', done: true, createdAt: '2026-12-17T00:00:02Z' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (isOpenCountRequest(path, init)) return openCountResponse(stored)
        if (method === 'GET') return jsonResponse(stored.map((task) => ({ ...task })))
        if (method === 'PATCH' && path === '/api/tasks/pending') {
          return new Promise<Response>((resolve) => {
            releaseComplete = () => {
              for (let index = 0; index < stored.length; index += 1) {
                if (!stored[index].done) stored[index] = { ...stored[index], done: true }
              }
              resolve(new Response(null, { status: 204 }))
            }
          })
        }
        if (method === 'POST') return jsonResponse({}, 500)
        throw new Error(`${method} ${path}`)
      }),
    )

    render(<App />)
    await screen.findByText('Hecho')
    await user.click(screen.getByRole('button', { name: 'Completar todas' }))
    await user.type(screen.getByLabelText('Nueva tarea'), 'Otra')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')

    await act(async () => {
      releaseComplete()
    })

    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Escribir tests' })).toBeChecked())
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('POST /api/tasks failed: 500')
  })
})
