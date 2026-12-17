import { useEffect, useState, type FormEvent } from 'react'
import { createTask, deleteTask, listTasks, setTaskDone, type Task } from './api'

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listTasks().then(setTasks, (e: Error) => setError(e.message))
  }, [])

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
      setTasks((current) => [...current, created])
      setTitle('')
    })
  }

  const toggle = (task: Task) =>
    run(async () => {
      const updated = await setTaskDone(task.id, !task.done)
      setTasks((current) => current.map((t) => (t.id === updated.id ? updated : t)))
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
