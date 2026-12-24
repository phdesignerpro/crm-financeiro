import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Field, Loading, Modal, PageHeader, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Permission, Role } from '../lib/types'

export default function RolesPage() {
  const { can } = useSession()
  const [editing, setEditing] = useState<Role | 'new' | null>(null)
  const query = useQuery({ queryKey: ['roles'], queryFn: () => api<{ roles: Role[]; catalog: Permission[] }>('/roles') })

  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  const { roles, catalog } = query.data

  return (
    <>
      <PageHeader title="Funções e permissões" description="As funções padrão são fixas; crie outras para as necessidades da agência." action={can('roles.manage') && <Button onClick={() => setEditing('new')}>Nova função</Button>} />
      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((role) => (
          <Card key={role.id}>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">{role.name}</h2>
              {role.is_system && <Badge>padrão</Badge>}
              <span className="ml-auto text-xs text-muted">{role.members_count} {role.members_count === 1 ? 'usuário' : 'usuários'}</span>
            </div>
            <ul className="[&_span]:whitespace-normal mt-3 flex flex-wrap gap-1.5">
              {catalog.filter((p) => role.permissions.includes(p.key)).map((p) => <li key={p.key}><Badge tone="brand">{p.label}</Badge></li>)}
              {role.permissions.length === 0 && <li className="text-sm text-muted">Sem permissões administrativas.</li>}
            </ul>
            {!role.is_system && can('roles.manage') && <Button variant="secondary" className="mt-4" onClick={() => setEditing(role)}>Editar</Button>}
          </Card>
        ))}
      </div>
      {editing && <RoleModal role={editing === 'new' ? null : editing} catalog={catalog} onClose={() => setEditing(null)} />}
    </>
  )
}

function RoleModal({ role, catalog, onClose }: { role: Role | null; catalog: Permission[]; onClose: () => void }) {
  const client = useQueryClient()
  const [name, setName] = useState(role?.name ?? '')
  const [permissions, setPermissions] = useState<string[]>(role?.permissions ?? [])

  const done = async () => {
    await client.invalidateQueries({ queryKey: ['roles'] })
    onClose()
  }
  const save = useSubmit(async () => {
    await api(role ? `/roles/${role.id}` : '/roles', role ? 'PATCH' : 'POST', { name, permissions })
    await done()
  })
  const remove = useSubmit(async () => {
    await api(`/roles/${role!.id}`, 'DELETE')
    await done()
  })

  return (
    <Modal title={role ? 'Editar função' : 'Nova função'} onClose={onClose}>
      <form onSubmit={save.submit} className="space-y-4">
        <Alert>{save.message ?? remove.error?.message}</Alert>
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={save.field('name')} maxLength={80} required />
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Permissões</legend>
          {catalog.map((p) => (
            <label key={p.key} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" className="accent-brand" checked={permissions.includes(p.key)}
                onChange={(e) => setPermissions((list) => (e.target.checked ? [...list, p.key] : list.filter((k) => k !== p.key)))} />
              {p.label}
            </label>
          ))}
        </fieldset>
        <div className="flex justify-between gap-2">
          <Button type="submit" disabled={save.busy}>Salvar</Button>
          {role && <Button variant="danger" disabled={remove.busy} onClick={() => remove.submit()}>Excluir função</Button>}
        </div>
      </form>
    </Modal>
  )
}
