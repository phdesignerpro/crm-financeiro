import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { PRIORITIES, TASK_STATUSES, type TaskCard, type TaskStatus } from '../lib/projects'
import { useSession } from '../lib/session'
import TaskModal from './TaskModal'
import { Alert, Badge, Empty, Loading } from './ui'

const VIEWS = { board: 'Quadro', list: 'Lista', calendar: 'Calendário' } as const

export function useRefreshProjects() {
  const client = useQueryClient()
  return () => Promise.all(['tasks', 'task', 'projects', 'project', 'timer', 'notices', 'dashboard', 'templates'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

/** Quadro, lista e calendário sobre o mesmo conjunto de tarefas. A tarefa aberta fica na URL (?tarefa=). */
export default function TaskViews({ projectId, showProject }: { projectId?: number; showProject?: boolean }) {
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<keyof typeof VIEWS>('board')
  const [mine, setMine] = useState(false)
  const [search, setSearch] = useState('')
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('sv').slice(0, 7))
  const open = Number(params.get('tarefa')) || null

  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  const filters = new URLSearchParams({
    ...(projectId ? { project_id: String(projectId) } : {}),
    ...(mine ? { mine: '1' } : {}),
    ...(search ? { search } : {}),
    ...(view === 'calendar' ? { from: `${month}-01`, to: `${month}-${lastDay}` } : {}),
  }).toString()
  const query = useQuery({ queryKey: ['tasks', filters], queryFn: () => api<{ total: number; tasks: TaskCard[] }>(`/tasks?${filters}`), placeholderData: keepPreviousData })

  const show = (id: number | null) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (id) next.set('tarefa', String(id))
    else next.delete('tarefa')
    return next
  }, { replace: !id })
  const tasks = query.data?.tasks ?? []

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Visualização" className="flex rounded-lg border border-line bg-surface p-0.5">
          {Object.entries(VIEWS).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key as keyof typeof VIEWS)}
              className={`rounded-md px-3 py-1.5 text-sm ${view === key ? 'bg-brand text-white' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={mine} onChange={(e) => setMine(e.target.checked)} />Só as minhas</label>
        <input aria-label="Buscar tarefa" placeholder="Buscar tarefa" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
      </div>

      {query.isPending && <Loading />}
      {query.isError && <Alert>{query.error.message}</Alert>}
      {query.data && query.data.total > tasks.length && <Alert tone="info">Mostrando {tasks.length} de {query.data.total} tarefas. Use a busca.</Alert>}
      {query.data && view === 'board' && <Board tasks={tasks} show={show} showProject={showProject} />}
      {query.data && view === 'list' && <List tasks={tasks} show={show} showProject={showProject} />}
      {view === 'calendar' && <Calendar month={month} setMonth={setMonth} tasks={tasks} show={show} />}
      {open && <TaskModal id={open} onClose={() => show(null)} onOpen={show} />}
    </>
  )
}

const Meta = ({ task, showProject }: { task: TaskCard; showProject?: boolean }) => (
  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
    {showProject && <span>{task.project}</span>}
    {task.assignee && <span>{task.assignee}</span>}
    {task.due_date && <span className={task.overdue ? 'font-medium text-red-600 dark:text-red-400' : ''}>{date(task.due_date)}</span>}
    {(task.priority === 'high' || task.priority === 'urgent') && <Badge tone="warn">{PRIORITIES[task.priority]}</Badge>}
    {task.is_delivery && <Badge tone="brand">Entrega</Badge>}
    {task.blocked && task.status !== 'done' && <Badge>Aguardando outra</Badge>}
    {task.parent_id && <Badge>Subtarefa</Badge>}
    {task.subtasks > 0 && <span>{task.subtasks_done}/{task.subtasks} subtarefas</span>}
    {task.checklist > 0 && <span>✓ {task.checklist_done}/{task.checklist}</span>}
  </span>
)

type ViewProps = { tasks: TaskCard[]; show: (id: number) => void; showProject?: boolean }

function Board({ tasks, show, showProject }: ViewProps) {
  const { can } = useSession()
  const refresh = useRefreshProjects()
  const [over, setOver] = useState<TaskStatus | null>(null)
  const [error, setError] = useState('')
  const work = can('projects.work')

  const move = async (id: number, status: TaskStatus) => {
    setError('')
    try { await api(`/tasks/${id}/status`, 'POST', { status }) } catch (e) {
      setError(e instanceof Error ? (e as { errors?: Record<string, string[]> }).errors?.status?.[0] ?? e.message : 'Não foi possível mover.')
    }
    await refresh()
  }

  return (
    <>
      <Alert>{error}</Alert>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {Object.entries(TASK_STATUSES).map(([key, label]) => {
          const status = key as TaskStatus
          const column = tasks.filter((t) => t.status === status)
          return (
            <section key={status} aria-label={label}
              onDragOver={(e) => { if (work) { e.preventDefault(); setOver(status) } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null) }}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData('text/plain')); if (id) void move(id, status) }}
              className={`w-64 shrink-0 rounded-2xl border p-2 lg:w-auto lg:flex-1 ${over === status ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}>
              <h2 className="flex items-center justify-between px-2 pb-2 pt-1 text-sm font-semibold">{label}<Badge>{column.length}</Badge></h2>
              <ul className="space-y-2">
                {column.map((task) => (
                  <li key={task.id} draggable={work} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(task.id))}
                    className={`rounded-xl border border-line bg-canvas p-3 text-sm ${work ? 'cursor-grab' : ''}`}>
                    <button type="button" onClick={() => show(task.id)} className="mb-1 block text-left font-medium hover:underline">{task.title}</button>
                    <Meta task={task} showProject={showProject} />
                    {work && (
                      <select aria-label={`Mover ${task.title}`} value={status} onChange={(e) => void move(task.id, e.target.value as TaskStatus)}
                        className="mt-2 w-full rounded-md border border-line bg-surface px-2 py-1 text-xs">
                        {Object.entries(TASK_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}

function List({ tasks, show, showProject }: ViewProps) {
  if (tasks.length === 0) return <Empty>Nenhuma tarefa.</Empty>
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
      {tasks.map((task) => (
        <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <button type="button" onClick={() => show(task.id)} className={`text-left text-sm font-medium hover:underline ${task.status === 'done' ? 'text-muted line-through' : ''}`}>{task.title}</button>
          <Meta task={task} showProject={showProject} />
          <span className="ml-auto"><Badge tone={task.status === 'done' ? 'good' : 'neutral'}>{TASK_STATUSES[task.status]}</Badge></span>
        </li>
      ))}
    </ul>
  )
}

function Calendar({ month, setMonth, tasks, show }: { month: string; setMonth: (m: string) => void; tasks: TaskCard[]; show: (id: number) => void }) {
  const [year, number] = month.split('-').map(Number)
  const offset = new Date(year, number - 1, 1).getDay()
  const days = new Date(year, number, 0).getDate()
  const shift = (step: number) => setMonth(new Date(year, number - 1 + step, 15).toLocaleDateString('sv').slice(0, 7))
  const title = new Date(year, number - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const today = new Date().toLocaleDateString('sv')

  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="mb-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Mês anterior" onClick={() => shift(-1)} className="rounded-lg p-1.5 hover:bg-canvas"><ChevronLeft size={18} /></button>
        <h2 className="w-44 text-center text-sm font-semibold first-letter:uppercase">{title}</h2>
        <button type="button" aria-label="Próximo mês" onClick={() => shift(1)} className="rounded-lg p-1.5 hover:bg-canvas"><ChevronRight size={18} /></button>
      </div>
      {/* No celular vira uma lista só com os dias que têm tarefas. */}
      <div className="hidden grid-cols-7 text-center text-xs text-muted sm:grid">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <span key={d} className="py-1">{d}</span>)}
      </div>
      <ol className="grid gap-px sm:grid-cols-7">
        {Array.from({ length: offset }, (_, i) => <li key={`v${i}`} className="hidden sm:block" />)}
        {Array.from({ length: days }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`
          const list = tasks.filter((t) => t.due_date === day)
          return (
            <li key={day} className={`min-h-24 min-w-0 border border-line p-1 ${list.length ? '' : 'hidden sm:block'}`}>
              <span className={`text-xs ${day === today ? 'rounded-full bg-brand px-1.5 text-white' : 'text-muted'}`}>{i + 1}</span>
              {list.map((t) => (
                <button key={t.id} type="button" onClick={() => show(t.id)} title={t.title}
                  className={`mt-1 block w-full truncate rounded px-1.5 py-0.5 text-left text-xs ${t.status === 'done' ? 'bg-canvas text-muted line-through' : t.overdue ? 'bg-red-500/15' : 'bg-brand-soft text-brand-ink'}`}>{t.title}</button>
              ))}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
