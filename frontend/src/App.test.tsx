import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Task } from './api'

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }))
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
          return jsonResponse(visible)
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
        if (method === 'PATCH') {
          const id = Number(url.pathname.split('/').pop())
          const { done } = JSON.parse(init!.body as string)
          const index = tasks.findIndex((task) => task.id === id)
          tasks[index] = { ...tasks[index], done }
          return jsonResponse(tasks[index])
        }
        if (method === 'DELETE') return jsonResponse(null, 204)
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

    expect(screen.queryByText('Escribir tests')).not.toBeInTheDocument()
  })

  it('shows an error when the API fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({}, 500)))
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('500')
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
})
