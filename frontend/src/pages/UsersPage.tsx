import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Field, Loading, Modal, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime, useSession } from '../lib/session'
import type { Member, Paginated, Permission, Role } from '../lib/types'

interface Invite { id: number; email: string; role: string; expires_at: string }
interface Roles { roles: Role[]; catalog: Permission[] }

export default function UsersPage() {
  const { can, organization, user } = useSession()
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<Member | null>(null)

  const members = useQuery({
    queryKey: ['members', search, page],
    queryFn: () => api<Paginated<Member>>(`/members?${new URLSearchParams({ search, page: String(page) })}`),
    placeholderData: keepPreviousData,
  })
  const invites = useQuery({ queryKey: ['invitations'], queryFn: () => api<Invite[]>('/invitations') })
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Roles>('/roles'), enabled: can('users.manage') })

  const revoke = async (id: number) => {
    await api(`/invitations/${id}`, 'DELETE')
    await client.invalidateQueries({ queryKey: ['invitations'] })
  }

  return (
    <>
      <PageHeader title="Usuários" description="Quem tem acesso à agência." action={can('users.manage') && <Button onClick={() => setInviting(true)}>Convidar usuário</Button>} />

      <Card>
        <div className="max-w-xs">
          <Field label="Buscar por nome ou e-mail" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        </div>
        {members.isPending ? <Loading /> : members.isError ? <Alert>{members.error.message}</Alert> : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="table-stack w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-medium">Usuário</th>
                    <th className="py-2 pr-4 font-medium">Função</th>
                    <th className="py-2 pr-4 font-medium">Situação</th>
                    <th className="py-2 pr-4 font-medium">2FA</th>
                    <th className="py-2 pr-4 font-medium">Último acesso</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {members.data.data.map((m) => (
                    <tr key={m.id} className="border-b border-line last:border-0">
                      <td className="py-2.5 pr-4"><p className="font-medium">{m.name}</p><p className="text-xs text-muted">{m.email}</p></td>
                      <td data-label="Função" className="py-2.5 pr-4"><Badge tone="brand">{m.role.name}</Badge></td>
                      <td data-label="Situação" className="py-2.5 pr-4"><Badge tone={m.is_active ? 'good' : 'neutral'}>{m.is_active ? 'Ativo' : 'Desativado'}</Badge></td>
                      <td data-label="2FA" className="py-2.5 pr-4"><Badge tone={m.two_factor_enabled ? 'good' : 'warn'}>{m.two_factor_enabled ? 'Ativo' : 'Inativo'}</Badge></td>
                      <td data-label="Último acesso" className="whitespace-nowrap py-2.5 pr-4 text-muted">{formatDateTime(m.last_login_at, organization.timezone)}</td>
                      <td className="py-2.5 text-right">
                        {can('users.manage') && m.email !== user.email && <Button variant="secondary" onClick={() => setEditing(m)}>Editar</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {members.data.total === 0 && <p className="py-6 text-center text-sm text-muted">Nenhum usuário encontrado.</p>}
            {members.data.last_page > 1 && (
              <div className="mt-4 flex items-center justify-end gap-2 text-sm">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <span className="text-muted">{members.data.current_page} de {members.data.last_page}</span>
                <Button variant="secondary" disabled={page >= members.data.last_page} onClick={() => setPage(page + 1)}>Próxima</Button>
              </div>
            )}
          </>
        )}
      </Card>

      {!!invites.data?.length && (
        <Card title="Convites pendentes" className="mt-4">
          <ul className="divide-y divide-line text-sm">
            {invites.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="font-medium">{i.email}</span>
                <Badge>{i.role}</Badge>
                <span className="text-muted">expira em {formatDateTime(i.expires_at, organization.timezone)}</span>
                {can('users.manage') && <Button variant="danger" className="ml-auto" onClick={() => revoke(i.id)}>Cancelar</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {inviting && roles.data && <InviteModal roles={roles.data.roles} onClose={() => setInviting(false)} />}
      {editing && roles.data && <EditModal member={editing} {...roles.data} onClose={() => setEditing(null)} />}
    </>
  )
}

function InviteModal({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const client = useQueryClient()
  const [email, setEmail] = useState('')
  const [roleId, setRoleId] = useState(roles.find((r) => r.name === 'Colaborador')?.id ?? roles[0].id)
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const form = useSubmit(async () => {
    setUrl((await api<{ url: string }>('/invitations', 'POST', { email, role_id: roleId })).url)
    await client.invalidateQueries({ queryKey: ['invitations'] })
  })

  return (
    <Modal title="Convidar usuário" onClose={onClose}>
      {url ? (
        <div className="space-y-3">
          <Alert tone="success">Convite criado e enviado para {email}.</Alert>
          <Field label="Link do convite (exibido só agora)" value={url} readOnly onFocus={(e) => e.target.select()} hint="Envie somente para a própria pessoa. Expira em 7 dias e funciona uma vez." />
          <Button onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true) }}>{copied ? 'Copiado' : 'Copiar link'}</Button>
        </div>
      ) : (
        <form onSubmit={form.submit} className="space-y-4">
          <Alert>{form.message}</Alert>
          <Field label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={form.field('email')} required />
          <Select label="Função" value={roleId} onChange={(e) => setRoleId(Number(e.target.value))}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <Button type="submit" disabled={form.busy}>Criar convite</Button>
        </form>
      )}
    </Modal>
  )
}

function EditModal({ member, roles, catalog, onClose }: Roles & { member: Member; onClose: () => void }) {
  const client = useQueryClient()
  const [roleId, setRoleId] = useState(member.role.id)
  const [active, setActive] = useState(member.is_active)
  const [granted, setGranted] = useState(member.granted)
  const [revoked, setRevoked] = useState(member.revoked)
  const role = roles.find((r) => r.id === roleId)

  const form = useSubmit(async () => {
    await api(`/members/${member.id}`, 'PATCH', { role_id: roleId, is_active: active, granted, revoked })
    await client.invalidateQueries({ queryKey: ['members'] })
    onClose()
  })

  const toggle = (key: string, checked: boolean) => {
    const inRole = role?.permissions.includes(key)
    setGranted((list) => [...list.filter((k) => k !== key), ...(checked && !inRole ? [key] : [])])
    setRevoked((list) => [...list.filter((k) => k !== key), ...(!checked && inRole ? [key] : [])])
  }

  return (
    <Modal title={member.name} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-4">
        <Alert>{form.message ?? form.error?.message}</Alert>
        <Select label="Função" value={roleId} onChange={(e) => { setRoleId(Number(e.target.value)); setGranted([]); setRevoked([]) }}>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={active} onChange={(e) => setActive(e.target.checked)} />Acesso ativo</label>
        <fieldset disabled={role?.is_owner}>
          <legend className="mb-1 text-sm font-medium">Permissões deste usuário</legend>
          <p className="mb-2 text-xs text-muted">{role?.is_owner ? 'O proprietário sempre tem todas as permissões.' : 'Parte da função escolhida. Marque ou desmarque para criar exceções.'}</p>
          {catalog.map((p) => (
            <label key={p.key} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" className="accent-brand" onChange={(e) => toggle(p.key, e.target.checked)}
                checked={role?.is_owner || granted.includes(p.key) || (!!role?.permissions.includes(p.key) && !revoked.includes(p.key))} />
              {p.label}
              {(granted.includes(p.key) || revoked.includes(p.key)) && <Badge tone="warn">exceção</Badge>}
            </label>
          ))}
        </fieldset>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
