import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ProjectForm from '../components/ProjectForm'
import { TaskForm } from '../components/TaskForm'
import TaskViews, { useRefreshProjects } from '../components/TaskViews'
import { Alert, Badge, Button, Field, Loading, Modal, PageHeader, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { duration, PROJECT_STATUSES, type ProjectDetail } from '../lib/projects'
import { useSession } from '../lib/session'

export default function ProjectPage() {
  const id = Number(useParams().id)
  const { can } = useSession()
  const navigate = useNavigate()
  const refresh = useRefreshProjects()
  const manage = can('projects.manage')
  const [modal, setModal] = useState<'task' | 'edit' | 'template' | null>(null)
  const query = useQuery({ queryKey: ['project', id], queryFn: () => api<ProjectDetail>(`/projects/${id}`), retry: false })

  if (query.isPending) return <Loading />
  if (query.isError) return <><Alert>Projeto não encontrado.</Alert><Link to="/projetos" className="mt-3 inline-block text-sm text-brand-ink underline">Voltar para Projetos</Link></>
  const project = query.data

  const remove = async () => {
    if (!window.confirm(`Excluir o projeto "${project.name}" e suas tarefas?`)) return
    await api(`/projects/${id}`, 'DELETE')
    await refresh()
    navigate('/projetos')
  }

  return (
    <>
      <Link to="/projetos" className="text-sm text-muted hover:underline">← Projetos</Link>
      <div className="mt-2">
        <PageHeader title={project.name} description={project.client ?? 'Projeto interno'} action={manage && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setModal('task')}>Nova tarefa</Button>
            <Button variant="secondary" onClick={() => setModal('edit')}>Editar</Button>
            <Button variant="secondary" onClick={() => setModal('template')}>Salvar como modelo</Button>
            <Button variant="danger" onClick={remove}>Excluir</Button>
          </div>
        )} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
        <Badge tone="brand">{PROJECT_STATUSES[project.status]}</Badge>
        <span>{project.progress}% concluído ({project.done_count}/{project.tasks_count})</span>
        {project.owner && <span>Responsável: {project.owner}</span>}
        {project.due_date && <span>Prazo: {date(project.due_date)}</span>}
        {project.time.total > 0 && <span title={project.time.by_member.map((m) => `${m.name}: ${duration(m.minutes)}`).join('\n')}>Horas: {project.time.by_member.map((m) => `${m.name} ${duration(m.minutes)}`).join(', ')}</span>}
      </div>
      {project.description && <p className="mb-4 whitespace-pre-wrap text-sm">{project.description}</p>}

      <TaskViews projectId={id} />

      {modal === 'task' && <TaskForm projectId={id} onClose={() => setModal(null)} />}
      {modal === 'edit' && <ProjectForm project={project} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}
      {modal === 'template' && <SaveTemplate projectId={id} name={project.name} onClose={() => setModal(null)} />}
    </>
  )
}

function SaveTemplate({ projectId, name: initial, onClose }: { projectId: number; name: string; onClose: () => void }) {
  const refresh = useRefreshProjects()
  const [name, setName] = useState(initial)
  const form = useSubmit(async () => {
    await api(`/projects/${projectId}/template`, 'POST', { name })
    await refresh()
    onClose()
  })
  return (
    <Modal title="Salvar como modelo" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Nome do modelo" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
        <Button type="submit" disabled={form.busy}>Salvar modelo</Button>
      </form>
    </Modal>
  )
}
