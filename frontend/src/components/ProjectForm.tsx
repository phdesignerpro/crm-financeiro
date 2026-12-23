import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { PROJECT_STATUSES, type Options, type ProjectDetail, type Template } from '../lib/projects'
import { useRefreshProjects } from './TaskViews'
import { Alert, Button, Field, Modal, Select, TextArea, useSubmit } from './ui'

export default function ProjectForm({ project, onClose, onSaved }: { project?: ProjectDetail; onClose: () => void; onSaved: (id: number) => void }) {
  const refresh = useRefreshProjects()
  const options = useQuery({ queryKey: ['project-options'], queryFn: () => api<Options>('/projects/options') })
  const templates = useQuery({ queryKey: ['templates'], queryFn: () => api<Template[]>('/project-templates'), enabled: !project })
  const [data, setData] = useState({
    name: project?.name ?? '', client_id: String(project?.client_id ?? ''), owner_id: String(project?.owner_id ?? ''), status: project?.status ?? 'active',
    start_date: project?.start_date ?? (project ? '' : new Date().toLocaleDateString('sv')), due_date: project?.due_date ?? '',
    description: project?.description ?? '', template_id: '',
  })
  const form = useSubmit(async () => {
    const saved = await api<{ id: number }>(project ? `/projects/${project.id}` : '/projects', project ? 'PATCH' : 'POST', {
      ...data, client_id: data.client_id || null, owner_id: data.owner_id || null, start_date: data.start_date || null, due_date: data.due_date || null, template_id: data.template_id || null,
    })
    await refresh()
    onSaved(saved.id)
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }) })

  return (
    <Modal title={project ? 'Editar projeto' : 'Novo projeto'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Nome do projeto" {...bind('name')} error={form.field('name')} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Cliente" {...bind('client_id')}>
            <option value="">Interno (sem cliente)</option>
            {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Responsável" {...bind('owner_id')}>
            <option value="">Sem responsável</option>
            {options.data?.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Field label="Início" type="date" {...bind('start_date')} />
          <Field label="Prazo final" type="date" {...bind('due_date')} error={form.field('due_date')} />
          <Select label="Situação" {...bind('status')}>{Object.entries(PROJECT_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          {!project && (
            <Select label="Usar modelo" {...bind('template_id')}>
              <option value="">Nenhum</option>
              {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.tasks.length} tarefas)</option>)}
            </Select>
          )}
        </div>
        <TextArea label="Descrição" {...bind('description')} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
