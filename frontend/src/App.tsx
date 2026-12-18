import { useEffect, useRef, useState, type FormEvent } from 'react'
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

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<TaskFilter>('all')
  const filterRef = useRef(filter)
  const listGen = useRef(0)
  const errorGen = useRef(0)
  const failedGens = useRef(new Set<number>())

  function newerRequestOpen(gen: number) {
    for (let next = gen + 1; next <= listGen.current; next += 1) {
      if (!failedGens.current.has(next)) return true
    }
    return false
  }

  function load(active: TaskFilter) {
    const gen = ++listGen.current
    const errorsBefore = errorGen.current
    return listTasks(statusFor(active)).then(
      (next) => {
        if (active !== filterRef.current || newerRequestOpen(gen)) return
        setTasks(next)
        if (gen === listGen.current && errorsBefore === errorGen.current) setError(null)
      },
      (e: Error) => {
        failedGens.current.add(gen)
        if (gen !== listGen.current || errorsBefore !== errorGen.current) return
        setError(e.message)
      },
    )
  }

  useEffect(() => {
    filterRef.current = filter
    void load(filter)
    return () => {
      listGen.current += 1
    }
  }, [filter])

  async function run(action: () => Promise<void>) {
    try {
      setError(null)
      await action()
    } catch (e) {
      errorGen.current += 1
      setError((e as Error).message)
    }
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    return run(async () => {
      await createTask(title)
      setTitle('')
      await load(filterRef.current)
    })
  }

  const toggle = (task: Task) =>
    run(async () => {
      await setTaskDone(task.id, !task.done)
      await load(filterRef.current)
    })

  const remove = (task: Task) =>
    run(async () => {
      await deleteTask(task.id)
      await load(filterRef.current)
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
