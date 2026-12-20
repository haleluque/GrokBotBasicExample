export interface Task {
  id: number
  title: string
  done: boolean
  createdAt: string
}

const EMPTY_TITLE_MESSAGE = 'Escribe un título antes de añadir la tarea.'
const EMPTY_EDIT_TITLE_MESSAGE = 'Escribe un título antes de guardar.'

function isTaskItemPath(path: string) {
  return /^\/api\/tasks\/[^/]+$/.test(path)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? 'GET'
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    if (response.status === 400 && method === 'POST' && path === '/api/tasks') {
      throw new Error(EMPTY_TITLE_MESSAGE)
    }
    if (response.status === 400 && method === 'PUT' && isTaskItemPath(path)) {
      throw new Error(EMPTY_EDIT_TITLE_MESSAGE)
    }
    throw new Error(`${method} ${path} failed: ${response.status}`)
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

export const listTasks = (status?: 'open' | 'done') =>
  request<Task[]>(status === undefined ? '/api/tasks' : `/api/tasks?status=${status}`)

const OPEN_COUNT_PATH = '/api/tasks?status=open&size=1'

export async function countOpenTasks(): Promise<number> {
  const response = await fetch(OPEN_COUNT_PATH, {
    headers: { 'Content-Type': 'application/json' },
  })
  if (!response.ok) {
    throw new Error(`GET ${OPEN_COUNT_PATH} failed: ${response.status}`)
  }
  const raw = response.headers.get('X-Total-Count')
  const count = Number(raw)
  if (raw === null || raw.trim() === '' || !Number.isInteger(count) || count < 0) {
    throw new Error(`GET ${OPEN_COUNT_PATH} failed: ${response.status}`)
  }
  return count
}

export const createTask = (title: string) =>
  request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify({ title }) })

export const setTaskDone = (id: number, done: boolean) =>
  request<Task>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ done }) })

export const updateTaskTitle = (id: number, title: string) =>
  request<Task>(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify({ title }) })

export const deleteTask = (id: number) =>
  request<void>(`/api/tasks/${id}`, { method: 'DELETE' })

export const deleteCompletedTasks = () =>
  request<void>('/api/tasks/completed', { method: 'DELETE' })

export const completePendingTasks = () =>
  request<void>('/api/tasks/pending', { method: 'PATCH', body: JSON.stringify({ done: true }) })
