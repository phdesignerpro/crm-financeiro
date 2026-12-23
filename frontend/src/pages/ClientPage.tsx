import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ClientForm from '../components/ClientForm'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Pager, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { ACTIVITY_TYPES, BILLING, PLATFORMS, SERVICE_STATUSES, STATUSES, STATUS_TONES, type Activity, type CatalogService, type Client, type ClientDocument, type Contact, type Contracted } from '../lib/clients'
import { date, formatDocument, money, parseAmount } from '../lib/format'
import { formatDateTime, useSession } from '../lib/session'
import type { Paginated } from '../lib/types'

const TABS = ['Visão geral', 'Serviços', 'Documentos', 'Histórico'] as const

/** Recarrega tudo o que depende de um cliente depois de uma alteração. */
function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['client', 'contracted', 'documents', 'activities', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export default function ClientPage() {
  const { id } = useParams()
  const { can } = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Visão geral')
  const [editing, setEditing] = useState(false)
  const query = useQuery({ queryKey: ['client', id], queryFn: () => api<Client>(`/clients/${id}`), retry: false })

  if (query.isPending) return <Loading />
  if (query.isError) return <><Alert>Cliente não encontrado.</Alert><Link to="/clientes" className="mt-3 inline-block text-sm text-brand-ink underline">Voltar para clientes</Link></>
  const client = query.data

  const remove = async () => {
    if (!window.confirm(`Excluir ${client.trade_name}? Ele deixa de aparecer no sistema, mas os dados são preservados no banco.`)) return
    await api(`/clients/${client.id}`, 'DELETE')
    await queryClient.invalidateQueries({ queryKey: ['clients'] })
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    navigate('/clientes')
  }

  return (
    <>
      <Link to="/clientes" className="text-sm text-muted hover:underline">← Clientes</Link>
      <div className="mt-2">
        <PageHeader title={client.trade_name} description={[client.legal_name, client.segment].filter(Boolean).join(' · ') || undefined}
          action={<div className="flex items-center gap-2">
            <Badge tone={STATUS_TONES[client.status]}>{STATUSES[client.status]}</Badge>
            {can('clients.manage') && <><Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button><Button variant="danger" onClick={remove}>Excluir</Button></>}
          </div>} />
      </div>

      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === name ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {name}
          </button>
        ))}
      </div>

      {tab === 'Visão geral' && <Overview client={client} />}
      {tab === 'Serviços' && <Services clientId={client.id} />}
      {tab === 'Documentos' && <Documents clientId={client.id} />}
      {tab === 'Histórico' && <History clientId={client.id} />}
      {editing && <ClientForm client={client} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </>
  )
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div><dt className="text-xs text-muted">{label}</dt><dd className="text-sm">{value}</dd></div>
)

function Overview({ client }: { client: Client }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const [contact, setContact] = useState<Contact | 'new' | null>(null)
  const [account, setAccount] = useState(false)
  const remove = async (path: string, label: string) => {
    if (!window.confirm(`Remover ${label}?`)) return
    await api(`/clients/${client.id}/${path}`, 'DELETE')
    await refresh()
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card title="Dados">
        <dl className="grid gap-3 sm:grid-cols-2">
          <Info label="CPF ou CNPJ" value={formatDocument(client.document)} />
          <Info label="Segmento" value={client.segment ?? '—'} />
          <Info label="Início" value={date(client.start_date)} />
          <Info label="Renovação" value={date(client.renewal_date)} />
          <Info label="Responsáveis" value={client.responsibles.map((r) => r.name).join(', ') || '—'} />
        </dl>
        {client.notes && <p className="mt-4 whitespace-pre-wrap border-t border-line pt-3 text-sm">{client.notes}</p>}
      </Card>

      <Card title="Contatos">
        {client.contacts.length === 0 && <Empty>Nenhum contato.</Empty>}
        <ul className="divide-y divide-line text-sm">
          {client.contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <div className="min-w-0">
                <p className="font-medium">{c.name} {c.is_primary && <Badge tone="brand">principal</Badge>}</p>
                <p className="break-all text-xs text-muted">{[c.role, c.email, c.phone].filter(Boolean).join(' · ')}</p>
              </div>
              {can('clients.manage') && <span className="ml-auto flex gap-2"><Button variant="secondary" onClick={() => setContact(c)}>Editar</Button><Button variant="danger" onClick={() => remove(`contacts/${c.id}`, c.name)}>Remover</Button></span>}
            </li>
          ))}
        </ul>
        {can('clients.manage') && <Button variant="secondary" className="mt-3" onClick={() => setContact('new')}>Adicionar contato</Button>}
      </Card>

      <Card title="Contas e integrações" description="Registro das contas do cliente. Não guarde senhas aqui." className="lg:col-span-2">
        <ul className="divide-y divide-line text-sm">
          {client.accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <Badge>{PLATFORMS[a.platform]}</Badge>
              <span className="font-medium">{a.name}</span>
              <span className="text-muted">{a.identifier}</span>
              {a.url && <a href={a.url} target="_blank" rel="noreferrer noopener" className="break-all text-brand-ink underline">{a.url}</a>}
              {can('clients.manage') && <Button variant="danger" className="ml-auto" onClick={() => remove(`accounts/${a.id}`, a.name)}>Remover</Button>}
            </li>
          ))}
        </ul>
        {client.accounts.length === 0 && <Empty>Nenhuma conta registrada.</Empty>}
        {can('clients.manage') && <Button variant="secondary" className="mt-3" onClick={() => setAccount(true)}>Adicionar conta</Button>}
      </Card>

      {contact && <ContactModal clientId={client.id} contact={contact === 'new' ? null : contact} onClose={() => setContact(null)} />}
      {account && <AccountModal clientId={client.id} onClose={() => setAccount(false)} />}
    </div>
  )
}

function ContactModal({ clientId, contact, onClose }: { clientId: number; contact: Contact | null; onClose: () => void }) {
  const refresh = useRefresh()
  const [data, setData] = useState({ name: contact?.name ?? '', role: contact?.role ?? '', email: contact?.email ?? '', phone: contact?.phone ?? '' })
  const [primary, setPrimary] = useState(contact?.is_primary ?? false)
  const form = useSubmit(async () => {
    await api(`/clients/${clientId}/contacts${contact ? `/${contact.id}` : ''}`, contact ? 'PATCH' : 'POST', { ...data, is_primary: primary })
    await refresh()
    onClose()
  })
  const input = (key: keyof typeof data, label: string, type = 'text') => (
    <Field label={label} type={type} value={data[key]} onChange={(e) => setData({ ...data, [key]: e.target.value })} error={form.field(key)} required={key === 'name'} />
  )

  return (
    <Modal title={contact ? 'Editar contato' : 'Novo contato'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        {input('name', 'Nome')}{input('role', 'Cargo')}{input('email', 'E-mail', 'email')}{input('phone', 'Telefone', 'tel')}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />Contato principal</label>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}

function AccountModal({ clientId, onClose }: { clientId: number; onClose: () => void }) {
  const refresh = useRefresh()
  const [data, setData] = useState({ platform: 'instagram', name: '', identifier: '', url: '' })
  const form = useSubmit(async () => {
    await api(`/clients/${clientId}/accounts`, 'POST', data)
    await refresh()
    onClose()
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }), error: form.field(key) })

  return (
    <Modal title="Nova conta" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Select label="Plataforma" value={data.platform} onChange={(e) => setData({ ...data, platform: e.target.value })}>
          {Object.entries(PLATFORMS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <Field label="Nome da conta" {...bind('name')} required />
        <Field label="Identificador (ID ou @usuário)" {...bind('identifier')} />
        <Field label="Link" type="url" placeholder="https://" {...bind('url')} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}

function Services({ clientId }: { clientId: number }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const write = can('clients.manage') && can('clients.financial')
  const [editing, setEditing] = useState<Contracted | 'new' | null>(null)
  const query = useQuery({ queryKey: ['contracted', clientId], queryFn: () => api<Contracted[]>(`/clients/${clientId}/services`) })

  const remove = async (item: Contracted) => {
    if (!window.confirm(`Remover "${item.name}"? Para manter o histórico de um serviço que terminou, edite e marque como Encerrado.`)) return
    await api(`/clients/${clientId}/services/${item.id}`, 'DELETE')
    await refresh()
  }

  return (
    <Card title="Serviços contratados">
      {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : query.data.length === 0 ? <Empty>Nenhum serviço contratado.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-medium">Serviço</th><th className="py-2 pr-4 font-medium">Cobrança</th>
                {can('clients.financial') && <th className="py-2 pr-4 text-right font-medium">Valor</th>}
                <th className="py-2 pr-4 font-medium">Vigência</th><th className="py-2 pr-4 font-medium">Situação</th><th />
              </tr>
            </thead>
            <tbody>
              {query.data.map((s) => (
                <tr key={s.id} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-4"><p className="font-medium">{s.name}</p><p className="text-xs text-muted">{s.description}</p></td>
                  <td className="py-2.5 pr-4">{BILLING[s.billing]}</td>
                  {can('clients.financial') && <td className="py-2.5 pr-4 text-right tabular-nums">{money(s.amount ?? 0)}</td>}
                  <td className="whitespace-nowrap py-2.5 pr-4 tabular-nums text-muted">{date(s.start_date)}{s.end_date && ` a ${date(s.end_date)}`}</td>
                  <td className="py-2.5 pr-4"><Badge tone={s.status === 'active' ? 'good' : 'neutral'}>{SERVICE_STATUSES[s.status]}</Badge></td>
                  <td className="py-2.5 text-right">{write && <span className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditing(s)}>Editar</Button><Button variant="danger" onClick={() => remove(s)}>Remover</Button></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {write && <Button variant="secondary" className="mt-3" onClick={() => setEditing('new')}>Adicionar serviço</Button>}
      {editing && <ContractModal clientId={clientId} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function ContractModal({ clientId, item, onClose }: { clientId: number; item: Contracted | null; onClose: () => void }) {
  const refresh = useRefresh()
  const catalog = useQuery({ queryKey: ['services'], queryFn: () => api<CatalogService[]>('/services') })
  const [data, setData] = useState({
    service_id: String(item?.service_id ?? ''),
    amount: item?.amount?.replace('.', ',') ?? '',
    billing: item?.billing ?? 'monthly',
    status: item?.status ?? 'active',
    start_date: item?.start_date ?? new Date().toLocaleDateString('en-CA'),
    end_date: item?.end_date ?? '',
    description: item?.description ?? '',
  })
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const amount = parseAmount(data.amount)
    if (amount === null) return setInvalid('Informe um valor como 1.500,00.')
    setInvalid('')
    await api(`/clients/${clientId}/services${item ? `/${item.id}` : ''}`, item ? 'PATCH' : 'POST', { ...data, amount, end_date: data.end_date || null })
    await refresh()
    onClose()
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }) })
  const options = catalog.data?.filter((s) => s.is_active || s.id === item?.service_id) ?? []

  return (
    <Modal title={item ? 'Editar contratação' : 'Adicionar serviço'} onClose={onClose}>
      {catalog.data && options.length === 0 ? (
        <p className="text-sm">O catálogo está vazio. <Link to="/servicos" className="text-brand-ink underline">Cadastre os serviços da agência</Link> primeiro.</p>
      ) : (
        <form onSubmit={form.submit} className="space-y-3">
          <Alert>{form.message}</Alert>
          <Select label="Serviço" {...bind('service_id')} required>
            <option value="">Selecione…</option>
            {options.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Valor (R$)" inputMode="decimal" {...bind('amount')} error={invalid || form.field('amount')} required />
            <Select label="Cobrança" {...bind('billing')}>{Object.entries(BILLING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <Field label="Início" type="date" {...bind('start_date')} error={form.field('start_date')} required />
            <Field label="Término (opcional)" type="date" {...bind('end_date')} error={form.field('end_date')} />
            <Select label="Situação" {...bind('status')}>{Object.entries(SERVICE_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </div>
          <Field label="Descrição (opcional)" {...bind('description')} maxLength={255} />
          <Button type="submit" disabled={form.busy}>Salvar</Button>
        </form>
      )}
    </Modal>
  )
}

function Documents({ clientId }: { clientId: number }) {
  const { can, organization } = useSession()
  const refresh = useRefresh()
  const query = useQuery({ queryKey: ['documents', clientId], queryFn: () => api<ClientDocument[]>(`/clients/${clientId}/documents`) })
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('document')
  const [file, setFile] = useState<File | null>(null)
  const [round, setRound] = useState(0)
  const upload = useSubmit(async () => {
    const body = new FormData()
    body.append('title', title)
    body.append('category', category)
    body.append('file', file!)
    await api(`/clients/${clientId}/documents`, 'POST', body)
    setTitle('')
    setFile(null)
    setRound((n) => n + 1) // limpa o campo de arquivo
    await refresh()
  })
  const remove = async (doc: ClientDocument) => {
    if (!window.confirm(`Excluir o arquivo "${doc.title}"? Esta ação não pode ser desfeita.`)) return
    await api(`/clients/${clientId}/documents/${doc.id}`, 'DELETE')
    await refresh()
  }

  return (
    <div className="space-y-4">
      <Card title="Contratos e documentos">
        {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : query.data.length === 0 ? <Empty>Nenhum arquivo.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {query.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <Badge tone={d.category === 'contract' ? 'brand' : 'neutral'}>{d.category === 'contract' ? 'Contrato' : 'Documento'}</Badge>
                <div className="min-w-0">
                  <p className="font-medium">{d.title}</p>
                  <p className="break-all text-xs text-muted">{d.original_name} · {Math.max(1, Math.round(d.size / 1024))} KB · {formatDateTime(d.created_at, organization.timezone)} · {d.uploaded_by}</p>
                </div>
                <span className="ml-auto flex gap-2">
                  <a href={`/api/clients/${clientId}/documents/${d.id}`} download className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 text-sm font-medium hover:bg-canvas"><Download size={16} />Baixar</a>
                  {can('clients.manage') && <Button variant="danger" onClick={() => remove(d)}>Excluir</Button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {can('clients.manage') && (
        <Card title="Anexar arquivo" description="PDF, DOCX, XLSX, PNG, JPG ou WebP, até 10 MB.">
          <form onSubmit={upload.submit} className="grid items-end gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3"><Alert>{upload.message ?? upload.field('file')}</Alert></div>
            <Field label="Título" value={title} onChange={(e) => setTitle(e.target.value)} error={upload.field('title')} required />
            <Select label="Tipo" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="document">Documento</option>
              {can('clients.financial') && <option value="contract">Contrato</option>}
            </Select>
            <Field key={round} label="Arquivo" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
            <Button type="submit" className="sm:w-fit" disabled={!file || upload.busy}>Enviar</Button>
          </form>
        </Card>
      )}
    </div>
  )
}

function History({ clientId }: { clientId: number }) {
  const { can, organization } = useSession()
  const refresh = useRefresh()
  const [page, setPage] = useState(1)
  const [type, setType] = useState('note')
  const [body, setBody] = useState('')
  const query = useQuery({ queryKey: ['activities', clientId, page], queryFn: () => api<Paginated<Activity>>(`/clients/${clientId}/activities?page=${page}`) })
  const form = useSubmit(async () => {
    await api(`/clients/${clientId}/activities`, 'POST', { type, body })
    setBody('')
    setPage(1)
    await refresh()
  })
  const labels: Record<string, string> = { ...ACTIVITY_TYPES, system: 'Sistema' }

  return (
    <div className="space-y-4">
      {can('clients.manage') && (
        <Card title="Registrar atividade">
          <form onSubmit={form.submit} className="space-y-3">
            <Alert>{form.message}</Alert>
            <div className="max-w-xs"><Select label="Tipo" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(ACTIVITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
            <TextArea label="O que aconteceu" value={body} onChange={(e) => setBody(e.target.value)} error={form.field('body')} maxLength={2000} required />
            <Button type="submit" disabled={form.busy}>Registrar</Button>
          </form>
        </Card>
      )}
      <Card title="Histórico">
        {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : (
          <>
            <ul className="divide-y divide-line text-sm">
              {query.data.data.map((a) => (
                <li key={a.id} className="py-2.5">
                  <p className="whitespace-pre-wrap">{a.body}</p>
                  <p className="mt-0.5 text-xs text-muted">{labels[a.type]} · {a.user ?? '—'} · {formatDateTime(a.occurred_at, organization.timezone)}</p>
                </li>
              ))}
            </ul>
            <Pager page={query.data.current_page} last={query.data.last_page} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  )
}
