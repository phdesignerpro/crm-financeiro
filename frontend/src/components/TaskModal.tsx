import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Play, Square, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { duration, TASK_STATUSES, type Options, type Running, type Task, type TaskStatus } from '../lib/projects'
import { formatDateTime, useSession } from '../lib/session'
import { TaskForm } from './TaskForm'
import { useRefreshProjects } from './TaskViews'
import { Alert, Badge, Button, Field, Loading, Modal, Select } from './ui'

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-t border-line pt-3"><h3 className="mb-2 text-sm font-semibold">{title}</h3>{children}</section>
)

export default function TaskModal({ id, onClose, onOpen }: { id: number; onClose: () => void; onOpen: (id: number) => void }) {
  const { can, organization } = useSession()
  const refresh = useRefreshProjects()
  const client = useQueryClient()
  const work = can('projects.work')
  const manage = can('projects.manage')
  const [editing, setEditing] = useState<'task' | 'subtask' | null>(null)
  const [error, setError] = useState('')
  const [item, setItem] = useState('')
  const [comment, setComment] = useState('')
  const [minutes, setMinutes] = useState('')
  const [workDate, setWorkDate] = useState(() => new Date().toLocaleDateString('sv'))
  const [round, setRound] = useState(0)

  const query = useQuery({ queryKey: ['task', id], queryFn: () => api<Task>(`/tasks/${id}`), retry: false })
  const options = useQuery({ queryKey: ['project-options'], queryFn: () => api<Options>('/projects/options') })
  const timer = useQuery({ queryKey: ['timer'], queryFn: () => api<Running>('/timer') })

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) {
      const errors = (e as { errors?: Record<string, string[]> }).errors
      setError(errors && Object.values(errors)[0] ? Object.values(errors)[0][0] : e instanceof Error ? e.message : 'Falha inesperada.')
    }
    await refresh()
  }
  const send = (event: FormEvent, action: () => Promise<unknown>) => { event.preventDefault(); void run(action) }

  if (query.isError) return <Modal title="Tarefa" onClose={onClose}><Alert>Tarefa não encontrada.</Alert></Modal>
  if (!query.data) return <Modal title="Tarefa" onClose={onClose}><Loading /></Modal>
  const task = query.data
  if (editing) {
    return <TaskForm projectId={task.project_id} task={editing === 'task' ? task : undefined} parentId={editing === 'subtask' ? task.id : undefined} onClose={() => setEditing(null)} />
  }

  // Atualiza a tela na hora; se o servidor recusar, a recarga desfaz.
  const checklist = (items: Task['checklist']) => {
    client.setQueryData<Task>(['task', id], (current) => current && { ...current, checklist: items })
    return run(() => api(`/tasks/${id}/checklist`, 'PUT', { items }))
  }
  const running = timer.data?.running?.task_id === id
  const assignee = options.data?.members.find((m) => m.id === task.assignee_id)?.name

  return (
    <Modal title={task.title} onClose={onClose}>
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-44">
            <Select label="Situação" value={task.status} disabled={!work} onChange={(e) => void run(() => api(`/tasks/${id}/status`, 'POST', { status: e.target.value as TaskStatus }))}>
              {Object.entries(TASK_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </div>
          <p className="text-sm text-muted">{task.project}{assignee && ` · ${assignee}`}{task.due_date && ` · prazo ${date(task.due_date)}`}</p>
        </div>
        {task.description && <p className="whitespace-pre-wrap text-sm">{task.description}</p>}
        {task.depends_on.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm">Depende de:
            {task.depends_on.map((d) => <button key={d.id} type="button" onClick={() => onOpen(d.id)}><Badge tone={d.status === 'done' ? 'good' : 'warn'}>{d.title}</Badge></button>)}
          </p>
        )}
        {manage && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing('task')}>Editar</Button>
            <Button variant="danger" onClick={() => window.confirm('Excluir esta tarefa e as subtarefas dela?') && void api(`/tasks/${id}`, 'DELETE').then(async () => { await refresh(); onClose() })}>Excluir</Button>
          </div>
        )}

        {!task.parent_id && (
          <Section title="Subtarefas">
            <ul className="space-y-1 text-sm">
              {task.subtasks.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <button type="button" onClick={() => onOpen(s.id)} className="text-left hover:underline">{s.title}</button>
                  <span className="ml-auto"><Badge tone={s.status === 'done' ? 'good' : 'neutral'}>{TASK_STATUSES[s.status]}</Badge></span>
                </li>
              ))}
            </ul>
            {manage && <Button variant="secondary" className="mt-2" onClick={() => setEditing('subtask')}>Nova subtarefa</Button>}
          </Section>
        )}

        <Section title="Checklist">
          <ul className="space-y-1">
            {task.checklist.map((c, index) => (
              <li key={index} className="flex items-center gap-2 text-sm">
                <label className="flex flex-1 items-center gap-2">
                  <input type="checkbox" className="accent-brand" checked={c.done} disabled={!work}
                    onChange={(e) => void checklist(task.checklist.map((x, i) => (i === index ? { ...x, done: e.target.checked } : x)))} />
                  <span className={c.done ? 'text-muted line-through' : ''}>{c.text}</span>
                </label>
                {work && <button type="button" aria-label={`Remover ${c.text}`} className="text-muted" onClick={() => void checklist(task.checklist.filter((_, i) => i !== index))}><X size={14} /></button>}
              </li>
            ))}
          </ul>
          {work && (
            <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { send(e, () => api(`/tasks/${id}/checklist`, 'PUT', { items: [...task.checklist, { text: item, done: false }] })); setItem('') }}>
              <div className="flex-1"><Field label="Novo item" value={item} onChange={(e) => setItem(e.target.value)} required maxLength={200} /></div>
              <Button type="submit" variant="secondary">Adicionar</Button>
            </form>
          )}
        </Section>

        <Section title={`Horas · ${duration(task.time.total)}`}>
          <ul className="space-y-1 text-sm">
            {task.time.entries.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <span className="tabular-nums">{date(t.work_date)}</span>
                <span className="text-muted">{t.user}{t.note && ` · ${t.note}`}</span>
                <span className="ml-auto tabular-nums">{t.minutes === null ? 'em andamento' : duration(t.minutes)}</span>
                {work && (t.mine || manage) && <button type="button" aria-label="Excluir registro de horas" className="text-muted" onClick={() => void run(() => api(`/time/${t.id}`, 'DELETE'))}><Trash2 size={14} /></button>}
              </li>
            ))}
          </ul>
          {work && (
            <div className="mt-2 space-y-2">
              {running
                ? <Button variant="secondary" onClick={() => void run(() => api('/timer/stop', 'POST'))}><Square size={14} />Parar cronômetro</Button>
                : <Button variant="secondary" onClick={() => void run(() => api(`/tasks/${id}/timer`, 'POST'))}><Play size={14} />Iniciar cronômetro</Button>}
              <form className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_auto] [&>*]:min-w-0 [&>button]:col-span-2 sm:[&>button]:col-span-1" onSubmit={(e) => { send(e, () => api(`/tasks/${id}/time`, 'POST', { work_date: workDate, minutes: Number(minutes) })); setMinutes('') }}>
                <Field label="Data" type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} required />
                <Field label="Minutos" type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} required />
                <Button type="submit" variant="secondary">Lançar</Button>
              </form>
            </div>
          )}
        </Section>

        <Section title="Anexos">
          <ul className="space-y-1 text-sm">
            {task.attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2">
                <a href={`/api/attachments/${a.id}`} download className="flex min-w-0 items-center gap-1.5 text-brand-ink hover:underline"><Download size={14} /><span className="truncate">{a.original_name}</span></a>
                {work && <button type="button" aria-label={`Excluir ${a.original_name}`} className="ml-auto text-muted" onClick={() => window.confirm('Excluir o arquivo?') && void run(() => api(`/attachments/${a.id}`, 'DELETE'))}><Trash2 size={14} /></button>}
              </li>
            ))}
          </ul>
          {work && (
            <input key={round} type="file" aria-label="Anexar arquivo" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp" className="mt-2 block text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                const body = new FormData()
                body.append('file', file)
                void run(() => api(`/tasks/${id}/attachments`, 'POST', body)).then(() => setRound((n) => n + 1))
              }} />
          )}
        </Section>

        <Section title="Comentários e histórico">
          {work && (
            <form className="mb-2 flex items-end gap-2" onSubmit={(e) => { send(e, () => api(`/tasks/${id}/comments`, 'POST', { body: comment })); setComment('') }}>
              <div className="flex-1"><Field label="Comentário" value={comment} onChange={(e) => setComment(e.target.value)} required maxLength={2000} /></div>
              <Button type="submit" variant="secondary">Comentar</Button>
            </form>
          )}
          <ul className="space-y-2 text-sm">
            {task.events.map((e) => (
              <li key={e.id} className={e.type === 'comment' ? 'rounded-lg bg-canvas p-2' : ''}>
                <p className={e.type === 'comment' ? 'whitespace-pre-wrap' : 'text-muted'}>{e.body}</p>
                <p className="text-xs text-muted">{e.user ?? '—'} · {formatDateTime(e.created_at, organization.timezone)}</p>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </Modal>
  )
}
