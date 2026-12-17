import { render, screen } from '@testing-library/react'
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
        if (method === 'GET') return jsonResponse(tasks)
        if (method === 'POST') {
          const { title } = JSON.parse(init!.body as string)
          const created = { id: 2, title, done: false, createdAt: '2026-12-17T00:00:01Z' }
          tasks.push(created)
          return jsonResponse(created, 201)
        }
        if (method === 'PATCH') {
          const { done } = JSON.parse(init!.body as string)
          tasks[0] = { ...tasks[0], done }
          return jsonResponse(tasks[0])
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
})
