import { useEffect, useState, type FormEvent } from 'react'
import { createTask, deleteTask, listTasks, setTaskDone, type Task } from './api'

type TaskFilter = 'all' | 'open' | 'done'

const FILTERS: { id: TaskFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'open', label: 'Pendientes' },
  { id: 'done', label: 'Completadas' },
]

function statusFor(filter: TaskFilter): 'open' | 'done' | undefined {
  if (filter === 'all') return undefined
  return filter
}

function shows(filter: TaskFilter, task: Task): boolean {
  const status = statusFor(filter)
  if (status === 'open') return !task.done
  if (status === 'done') return task.done
  return true
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<TaskFilter>('all')

  useEffect(() => {
    let active = true
    listTasks(statusFor(filter)).then(
      (next) => {
        if (!active) return
        setError(null)
        setTasks(next)
      },
      (e: Error) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [filter])

  async function run(action: () => Promise<void>) {
    try {
      setError(null)
      await action()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    return run(async () => {
      const created = await createTask(title)
      setTasks((current) => (shows(filter, created) ? [...current, created] : current))
      setTitle('')
    })
  }

  const toggle = (task: Task) =>
    run(async () => {
      const updated = await setTaskDone(task.id, !task.done)
      setTasks((current) =>
        shows(filter, updated)
          ? current.map((t) => (t.id === updated.id ? updated : t))
          : current.filter((t) => t.id !== updated.id),
      )
    })

  const remove = (task: Task) =>
    run(async () => {
      await deleteTask(task.id)
      setTasks((current) => current.filter((t) => t.id !== task.id))
    })

  return (
    <main>
      <h1>Tareas</h1>
      <form onSubmit={add}>
        <input
          aria-label="Nueva tarea"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Qué hay que hacer"
        />
        <button type="submit">Añadir</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="filters" role="group" aria-label="Filtrar tareas">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <label>
              <input type="checkbox" checked={task.done} onChange={() => toggle(task)} />
              <span className={task.done ? 'done' : undefined}>{task.title}</span>
            </label>
            <button onClick={() => remove(task)} aria-label={`Borrar ${task.title}`}>
              Borrar
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
