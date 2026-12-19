import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createTask, deleteCompletedTasks, deleteTask, listTasks, setTaskDone, updateTaskTitle, type Task } from './api'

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
  const [editing, setEditing] = useState<{ id: number; title: string } | null>(null)
  const [draft, setDraft] = useState('')
  const [pendingSaveIds, setPendingSaveIds] = useState<ReadonlySet<number>>(() => new Set())
  const filterRef = useRef(filter)
  const listGen = useRef(0)
  const errorGen = useRef(0)
  const failedGens = useRef(new Set<number>())
  const editSession = useRef(0)
  const editingRef = useRef(editing)
  const draftRef = useRef(draft)
  const tasksRef = useRef(tasks)
  const savingIds = useRef(new Set<number>())
  const cancelledSessions = useRef(new Set<number>())
  const cancelEditRef = useRef<() => void>(() => {})

  function newerRequestOpen(gen: number) {
    for (let next = gen + 1; next <= listGen.current; next += 1) {
      if (!failedGens.current.has(next)) return true
    }
    return false
  }

  function load(active: TaskFilter, sinceError?: number, reconcile?: (next: Task[]) => Task[]) {
    const gen = ++listGen.current
    const errorsBefore = sinceError ?? errorGen.current
    return listTasks(statusFor(active)).then(
      (next) => {
        if (active !== filterRef.current || newerRequestOpen(gen)) return
        const applied = reconcile ? reconcile(next) : next
        tasksRef.current = applied
        setTasks(applied)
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

  useEffect(() => {
    tasksRef.current = tasks
  })

  useEffect(() => {
    cancelEditRef.current = cancelEdit
  })

  useEffect(() => {
    if (editing === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancelEditRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [editing])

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

  const clearCompleted = () => {
    const errorsBefore = errorGen.current
    return run(async () => {
      await deleteCompletedTasks()
      await load(filterRef.current, errorsBefore)
    })
  }

  function beginEdit(task: Task) {
    editSession.current += 1
    const next = { id: task.id, title: task.title }
    editingRef.current = next
    draftRef.current = task.title
    setEditing(next)
    setDraft(task.title)
  }

  function cancelEdit() {
    cancelledSessions.current.add(editSession.current)
    editSession.current += 1
    editingRef.current = null
    draftRef.current = ''
    setEditing(null)
    setDraft('')
    setError((current) => (current === 'Escribe un título antes de guardar.' ? null : current))
  }

  function endSave(taskId: number) {
    savingIds.current.delete(taskId)
    setPendingSaveIds((current) => {
      if (!current.has(taskId)) return current
      const next = new Set(current)
      next.delete(taskId)
      return next
    })
  }

  function saveWasCancelled(sessionAtSend: number) {
    return cancelledSessions.current.has(sessionAtSend)
  }

  function saveEdit(task: Task) {
    if (savingIds.current.has(task.id)) return
    savingIds.current.add(task.id)
    setPendingSaveIds((current) => {
      const next = new Set(current)
      next.add(task.id)
      return next
    })
    const sessionAtSend = editSession.current
    const titleToSave = draftRef.current
    const doneAtSend = task.done
    const errorsBefore = errorGen.current
    setError(null)
    return updateTaskTitle(task.id, titleToSave).then(
      async (updated) => {
        endSave(task.id)
        if (saveWasCancelled(sessionAtSend)) return
        const keptDone = tasksRef.current.find((item) => item.id === updated.id)?.done ?? doneAtSend
        setTasks((current) =>
          current.map((item) => (item.id === updated.id ? { ...updated, done: item.done } : item)),
        )
        const stillThisTask = editingRef.current?.id === task.id && editSession.current === sessionAtSend
        if (stillThisTask && draftRef.current === titleToSave) {
          editingRef.current = null
          draftRef.current = ''
          setEditing(null)
          setDraft('')
        }
        await load(filterRef.current, errorsBefore, (next) =>
          next.map((item) =>
            item.id === updated.id && item.done === doneAtSend && keptDone !== doneAtSend
              ? { ...item, done: keptDone }
              : item,
          ),
        )
      },
      (e: Error) => {
        endSave(task.id)
        if (saveWasCancelled(sessionAtSend)) return
        if (errorGen.current !== errorsBefore) return
        errorGen.current += 1
        setError(e.message)
      },
    )
  }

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
            {editing?.id === task.id ? (
              <form
                className="edit-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void saveEdit(task)
                }}
              >
                <input
                  aria-label={`Título de ${editing.title}`}
                  value={draft}
                  onChange={(event) => {
                    draftRef.current = event.target.value
                    setDraft(event.target.value)
                  }}
                />
                <button type="submit" disabled={pendingSaveIds.has(task.id)}>
                  Guardar
                </button>
                <button type="button" onClick={cancelEdit}>
                  Cancelar
                </button>
              </form>
            ) : (
              <>
                <label>
                  <input type="checkbox" checked={task.done} onChange={() => toggle(task)} />
                  <span className={task.done ? 'done' : undefined}>{task.title}</span>
                </label>
                <span className="row-actions">
                  <button type="button" onClick={() => beginEdit(task)} aria-label={`Editar ${task.title}`}>
                    Editar
                  </button>
                  <button onClick={() => remove(task)} aria-label={`Borrar ${task.title}`}>
                    Borrar
                  </button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => void clearCompleted()}>
        Borrar completadas
      </button>
    </main>
  )
}
