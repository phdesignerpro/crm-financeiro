import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Folder, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import ProjectForm from '../components/ProjectForm'
import Tabs from '../components/Tabs'
import TaskViews, { useRefreshProjects } from '../components/TaskViews'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Pager, Progress, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { PRIORITIES, PROJECT_STATUSES, type Priority, type Project, type Template, type TemplateTask } from '../lib/projects'
import { useSession } from '../lib/session'

const TABS = ['Projetos', 'Todas as tarefas', 'Modelos'] as const

export default function ProjectsPage() {
  const { can } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<(typeof TABS)[number]>(params.has('tarefa') ? 'Todas as tarefas' : 'Projetos')
  const [creating, setCreating] = useState(false)

  return (
    <>
      <PageHeader title="Projetos" description="Entregas e tarefas da equipe." action={can('projects.manage') && <Button onClick={() => setCreating(true)}>Novo projeto</Button>} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'Projetos' && <ProjectList />}
      {tab === 'Todas as tarefas' && <TaskViews showProject />}
      {tab === 'Modelos' && <Templates />}
      {creating && <ProjectForm onClose={() => setCreating(false)} onSaved={(id) => navigate(`/projetos/${id}`)} />}
    </>
  )
}

function ProjectList() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['projects', search, status, page],
    queryFn: () => api<{ data: Project[]; last_page: number }>(`/projects?${new URLSearchParams({ search, status, page: String(page) })}`),
    placeholderData: keepPreviousData,
  })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Buscar projeto" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        <Select label="Situação" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Todas</option>
          {Object.entries(PROJECT_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>
      {query.isPending && <Loading />}
      {query.data?.data.length === 0 && <Empty>Nenhum projeto.</Empty>}
      {!!query.data?.data.length && (
        <Card>
          <div className="overflow-x-auto">
            <table className="table-stack w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr className="border-b border-line">{['Projeto', 'Cliente', 'Situação', 'Progresso', 'Prazo'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {query.data.data.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="py-3 pr-4">
                      <Link to={`/projetos/${p.id}`} className="flex items-center gap-3 font-semibold hover:underline">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink"><Folder size={15} /></span>{p.name}
                      </Link>
                    </td>
                    <td data-label="Cliente" className="py-3 pr-4 text-muted">{p.client ?? 'Interno'}</td>
                    <td data-label="Situação" className="py-3 pr-4"><Badge tone={p.status === 'done' ? 'good' : p.status === 'paused' ? 'warn' : 'brand'}>{PROJECT_STATUSES[p.status]}</Badge></td>
                    <td data-label="Progresso" className="py-3 pr-4"><div className="flex items-center gap-2"><span className="w-20"><Progress value={p.progress} /></span><span className="tabular-nums">{p.progress}%</span><span className="text-xs text-muted">({p.done_count}/{p.tasks_count})</span></div></td>
                    <td data-label="Prazo" className="py-3 tabular-nums text-muted">{p.due_date ? date(p.due_date) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Pager page={page} last={query.data?.last_page ?? 1} onChange={setPage} />
    </>
  )
}

function Templates() {
  const { can } = useSession()
  const refresh = useRefreshProjects()
  const manage = can('projects.manage')
  const query = useQuery({ queryKey: ['templates'], queryFn: () => api<Template[]>('/project-templates') })
  const [editing, setEditing] = useState<Template | 'new' | null>(null)
  if (query.isPending) return <Loading />

  return (
    <Card title="Modelos de projeto" description="Ao criar um projeto com um modelo, as tarefas nascem com prazos contados a partir do início. Também dá para salvar um projeto existente como modelo.">
      {query.data?.length === 0 && <Empty>Nenhum modelo.</Empty>}
      <ul className="divide-y divide-line text-sm">
        {query.data?.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="font-medium">{t.name}</span><span className="text-muted">{t.tasks.length} tarefas</span>
            {manage && (
              <span className="ml-auto flex gap-1">
                <Button variant="secondary" onClick={() => setEditing(t)}>Editar</Button>
                <Button variant="danger" onClick={() => window.confirm(`Excluir o modelo "${t.name}"?`) && void api(`/project-templates/${t.id}`, 'DELETE').then(refresh)}>Excluir</Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {manage && <Button variant="secondary" className="mt-3" onClick={() => setEditing('new')}>Novo modelo</Button>}
      {editing && <TemplateModal template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

const blank: TemplateTask = { title: '', priority: 'normal', offset_days: null, checklist: [], is_delivery: false }

function TemplateModal({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const refresh = useRefreshProjects()
  const [name, setName] = useState(template?.name ?? '')
  // A checklist é editada como texto, um item por linha.
  const [tasks, setTasks] = useState((template?.tasks ?? [blank]).map((t) => ({ ...t, lines: t.checklist.join('\n') })))
  const change = (index: number, patch: Partial<(typeof tasks)[number]>) => setTasks((list) => list.map((t, i) => (i === index ? { ...t, ...patch } : t)))
  const form = useSubmit(async () => {
    await api(template ? `/project-templates/${template.id}` : '/project-templates', template ? 'PATCH' : 'POST', {
      name, tasks: tasks.map(({ lines, ...t }) => ({ ...t, checklist: lines.split('\n').map((l) => l.trim()).filter(Boolean) })),
    })
    await refresh()
    onClose()
  })

  return (
    <Modal title={template ? 'Editar modelo' : 'Novo modelo'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message)}</Alert>
        <Field label="Nome do modelo" value={name} onChange={(e) => setName(e.target.value)} required />
        {tasks.map((task, index) => (
          <fieldset key={index} className="space-y-2 rounded-lg border border-line p-3">
            <legend className="px-1 text-xs text-muted">Tarefa {index + 1}</legend>
            <Field label="Título da tarefa" value={task.title} onChange={(e) => change(index, { title: e.target.value })} required />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Prazo (dias após o início)" type="number" min={0} max={730} value={task.offset_days ?? ''} onChange={(e) => change(index, { offset_days: e.target.value === '' ? null : Number(e.target.value) })} />
              <Select label="Prioridade" value={task.priority} onChange={(e) => change(index, { priority: e.target.value as Priority })}>
                {Object.entries(PRIORITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </div>
            <TextArea label="Checklist (um item por linha)" value={task.lines} onChange={(e) => change(index, { lines: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={task.is_delivery} onChange={(e) => change(index, { is_delivery: e.target.checked })} />É uma entrega ao cliente</label>
            {tasks.length > 1 && <Button variant="danger" onClick={() => setTasks((list) => list.filter((_, i) => i !== index))}><Trash2 size={14} />Remover</Button>}
          </fieldset>
        ))}
        <Button variant="secondary" onClick={() => setTasks((list) => [...list, { ...blank, lines: '' }])}><Plus size={14} />Adicionar tarefa</Button>
        <div><Button type="submit" disabled={form.busy}>Salvar</Button></div>
      </form>
    </Modal>
  )
}
