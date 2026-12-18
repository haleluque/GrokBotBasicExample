export interface Task {
  id: number
  title: string
  done: boolean
  createdAt: string
}

const EMPTY_TITLE_MESSAGE = 'Escribe un título antes de añadir la tarea.'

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
    throw new Error(`${method} ${path} failed: ${response.status}`)
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

export const listTasks = (status?: 'open' | 'done') =>
  request<Task[]>(status === undefined ? '/api/tasks' : `/api/tasks?status=${status}`)

export const createTask = (title: string) =>
  request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify({ title }) })

export const setTaskDone = (id: number, done: boolean) =>
  request<Task>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ done }) })

export const deleteTask = (id: number) =>
  request<void>(`/api/tasks/${id}`, { method: 'DELETE' })
