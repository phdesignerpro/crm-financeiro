import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { SERVICE_TYPES, type CatalogService } from '../lib/clients'
import { useSession } from '../lib/session'

export default function ServicesPage() {
  const { can } = useSession()
  const [editing, setEditing] = useState<CatalogService | 'new' | null>(null)
  const query = useQuery({ queryKey: ['services'], queryFn: () => api<CatalogService[]>('/services') })

  return (
    <>
      <PageHeader title="Serviços" description="O que a agência vende. Os valores são definidos por cliente." action={can('services.manage') && <Button onClick={() => setEditing('new')}>Novo serviço</Button>} />
      <Card>
        {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : query.data.length === 0 ? <Empty>Nenhum serviço cadastrado ainda.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {query.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="font-medium">{s.name}</span>
                <Badge tone="brand">{SERVICE_TYPES[s.type]}</Badge>
                {!s.is_active && <Badge>inativo</Badge>}
                {can('services.manage') && <Button variant="secondary" className="ml-auto" onClick={() => setEditing(s)}>Editar</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editing && <ServiceModal service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function ServiceModal({ service, onClose }: { service: CatalogService | null; onClose: () => void }) {
  const client = useQueryClient()
  const [name, setName] = useState(service?.name ?? '')
  const [type, setType] = useState<string>(service?.type ?? 'social_media')
  const [active, setActive] = useState(service?.is_active ?? true)
  const form = useSubmit(async () => {
    await api(service ? `/services/${service.id}` : '/services', service ? 'PATCH' : 'POST', { name, type, is_active: active })
    await client.invalidateQueries({ queryKey: ['services'] })
    onClose()
  })

  return (
    <Modal title={service ? 'Editar serviço' : 'Novo serviço'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
        <Select label="Tipo" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(SERVICE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={active} onChange={(e) => setActive(e.target.checked)} />Disponível para novas contratações</label>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
