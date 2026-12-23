import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { PRIORITIES, RECURRENCES, type Options, type Task, type TaskCard } from '../lib/projects'
import { useRefreshProjects } from './TaskViews'
import { Alert, Button, Field, Modal, Select, TextArea, useSubmit } from './ui'

export function TaskForm({ projectId, task, parentId, onClose }: { projectId: number; task?: Task; parentId?: number; onClose: () => void }) {
  const refresh = useRefreshProjects()
  const options = useQuery({ queryKey: ['project-options'], queryFn: () => api<Options>('/projects/options') })
  const siblings = useQuery({ queryKey: ['tasks', `project_id=${projectId}`], queryFn: () => api<{ tasks: TaskCard[] }>(`/tasks?project_id=${projectId}`), enabled: !!task })
  const [data, setData] = useState({
    title: task?.title ?? '', description: task?.description ?? '', priority: task?.priority ?? 'normal', assignee_id: String(task?.assignee_id ?? ''),
    due_date: task?.due_date ?? '', recurrence: task?.recurrence ?? 'none', is_delivery: task?.is_delivery ?? false,
  })
  const [depends, setDepends] = useState<number[]>(task?.depends_on.map((d) => d.id) ?? [])
  const form = useSubmit(async () => {
    const body = { ...data, assignee_id: data.assignee_id || null, due_date: data.due_date || null, parent_id: task ? task.parent_id : (parentId ?? null) }
    await api(task ? `/tasks/${task.id}` : `/projects/${projectId}/tasks`, task ? 'PATCH' : 'POST', task ? { ...body, depends_on: depends } : body)
    await refresh()
    onClose()
  })
  const bind = (key: Exclude<keyof typeof data, 'is_delivery'>) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }) })
  const candidates = siblings.data?.tasks.filter((t) => t.id !== task?.id) ?? []

  return (
    <Modal title={task ? 'Editar tarefa' : parentId ? 'Nova subtarefa' : 'Nova tarefa'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message ?? form.field('parent_id') ?? form.field('depends_on')}</Alert>
        <Field label="Título" {...bind('title')} error={form.field('title')} required />
        <TextArea label="Descrição" {...bind('description')} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Responsável" {...bind('assignee_id')}>
            <option value="">Sem responsável</option>
            {options.data?.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Field label="Prazo" type="date" {...bind('due_date')} />
          <Select label="Prioridade" {...bind('priority')}>{Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select label="Repetição" {...bind('recurrence')}>{Object.entries(RECURRENCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </div>
        {data.recurrence !== 'none' && <p className="text-xs text-muted">A próxima é criada quando esta for concluída.</p>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={data.is_delivery} onChange={(e) => setData({ ...data, is_delivery: e.target.checked })} />É uma entrega ao cliente</label>
        {task && candidates.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Depende de (só conclui depois destas)</legend>
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {candidates.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="accent-brand" checked={depends.includes(t.id)} onChange={(e) => setDepends(e.target.checked ? [...depends, t.id] : depends.filter((x) => x !== t.id))} />{t.title}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
