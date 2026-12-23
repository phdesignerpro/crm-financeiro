import { useQuery } from '@tanstack/react-query'
import { Download, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { LeadForm, useMoveLead, useRefreshCrm } from '../components/crm'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { ACTIVITY_TYPES, BILLING } from '../lib/clients'
import { PROPOSAL_STATUSES, SOURCES, type Lead, type Proposal, type ProposalItem, type Stage } from '../lib/crm'
import { date, money, parseAmount } from '../lib/format'
import { formatDateTime, useSession } from '../lib/session'

const Info = ({ label, value }: { label: string; value: string }) => (
  <div><dt className="text-xs text-muted">{label}</dt><dd className="break-words text-sm">{value}</dd></div>
)

export default function LeadPage() {
  const { id } = useParams()
  const { can, organization } = useSession()
  const navigate = useNavigate()
  const refresh = useRefreshCrm()
  const manage = can('crm.manage')
  const [editing, setEditing] = useState(false)
  const [converting, setConverting] = useState(false)
  const [type, setType] = useState('call')
  const [body, setBody] = useState('')
  const { move, dialog, error } = useMoveLead()
  const query = useQuery({ queryKey: ['lead', id], queryFn: () => api<Lead>(`/leads/${id}`), retry: false })
  const stages = useQuery({ queryKey: ['stages'], queryFn: () => api<Stage[]>('/crm/stages') })
  const contact = useSubmit(async () => {
    await api(`/leads/${id}/activities`, 'POST', { type, body })
    setBody('')
    await refresh()
  })

  if (query.isPending) return <Loading />
  if (query.isError) return <><Alert>Lead não encontrado.</Alert><Link to="/crm" className="mt-3 inline-block text-sm text-brand-ink underline">Voltar para o CRM</Link></>
  const lead = query.data
  const labels: Record<string, string> = { ...ACTIVITY_TYPES, system: 'Sistema' }

  const remove = async () => {
    if (!window.confirm(`Excluir o lead ${lead.name}?`)) return
    await api(`/leads/${lead.id}`, 'DELETE')
    await refresh()
    navigate('/crm')
  }

  return (
    <>
      <Link to="/crm" className="text-sm text-muted hover:underline">← CRM</Link>
      <div className="mt-2">
        <PageHeader title={lead.name} description={lead.contact_name ?? undefined}
          action={manage && <div className="flex gap-2"><Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button><Button variant="danger" onClick={remove}>Excluir</Button></div>} />
      </div>
      <Alert>{error}</Alert>

      {lead.stage_kind === 'won' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm">
          {lead.client_id ? (
            <>Este lead já é cliente. {can('clients.view') && <Link to={`/clientes/${lead.client_id}`} className="font-medium text-brand-ink underline">Abrir cadastro</Link>}</>
          ) : (
            <>Negócio fechado. {manage && can('clients.manage') && <Button onClick={() => setConverting(true)}>Converter em cliente</Button>}</>
          )}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Dados">
          <div className="mb-4 max-w-xs">
            <Select label="Etapa" value={lead.stage_id} disabled={!manage} onChange={(e) => move(lead.id, stages.data!.find((s) => s.id === Number(e.target.value))!)}>
              {stages.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Info label="Valor estimado" value={`${money(lead.estimated_value)}${lead.billing === 'monthly' ? ' por mês' : ''}`} />
            <Info label="Serviço de interesse" value={lead.service ?? '—'} />
            <Info label="Origem" value={SOURCES[lead.source]} />
            <Info label="Responsável" value={lead.owner ?? '—'} />
            <Info label="E-mail" value={lead.email ?? '—'} />
            <Info label="Telefone" value={lead.phone ?? '—'} />
            <Info label="Próximo follow-up" value={[date(lead.next_follow_up), lead.follow_up_note].filter((v) => v && v !== '—').join(' · ') || '—'} />
            {lead.lost_reason && <Info label="Motivo da perda" value={lead.lost_reason} />}
          </dl>
          {lead.notes && <p className="mt-4 whitespace-pre-wrap border-t border-line pt-3 text-sm">{lead.notes}</p>}
        </Card>

        <Proposals lead={lead} />

        <Card title="Histórico de contatos" className="lg:col-span-2">
          {manage && (
            <form onSubmit={contact.submit} className="mb-4 space-y-3">
              <Alert>{contact.message}</Alert>
              <div className="max-w-xs"><Select label="Tipo" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(ACTIVITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
              <TextArea label="O que foi conversado" value={body} onChange={(e) => setBody(e.target.value)} error={contact.field('body')} required />
              <Button type="submit" disabled={contact.busy}>Registrar contato</Button>
            </form>
          )}
          <ul className="divide-y divide-line text-sm">
            {lead.activities.map((a) => (
              <li key={a.id} className="py-2.5">
                <p className="whitespace-pre-wrap">{a.body}</p>
                <p className="mt-0.5 text-xs text-muted">{labels[a.type]} · {a.user ?? '—'} · {formatDateTime(a.occurred_at, organization.timezone)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {editing && <LeadForm lead={lead} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
      {converting && <ConvertModal lead={lead} onClose={() => setConverting(false)} />}
      {dialog}
    </>
  )
}

function ConvertModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const refresh = useRefreshCrm()
  const offer = !!lead.service_id && can('clients.financial')
  const [withService, setWithService] = useState(offer)
  const form = useSubmit(async () => {
    const { client_id } = await api<{ client_id: number }>(`/leads/${lead.id}/convert`, 'POST', { create_service: withService })
    await refresh()
    navigate(`/clientes/${client_id}`)
  })

  return (
    <Modal title="Converter em cliente" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <p className="text-sm">Será criado o cliente <strong>{lead.name}</strong>, com o contato do lead, em "Em implantação".</p>
        {offer && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-brand" checked={withService} onChange={(e) => setWithService(e.target.checked)} />
            Contratar "{lead.service}" por {money(lead.estimated_value)} ({BILLING[lead.billing].toLowerCase()}). Confira se é o valor fechado.
          </label>
        )}
        <Button type="submit" disabled={form.busy}>Criar cliente</Button>
      </form>
    </Modal>
  )
}

function Proposals({ lead }: { lead: Lead }) {
  const { can } = useSession()
  const refresh = useRefreshCrm()
  const manage = can('crm.manage')
  const [editing, setEditing] = useState<{ proposal?: Proposal; copy?: boolean } | null>(null)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await refresh()
  }
  const setStatus = (p: Proposal, status: string, question: string) => window.confirm(question) && void run(() => api(`/proposals/${p.id}/status`, 'POST', { status }))

  return (
    <Card title="Propostas">
      <Alert>{error}</Alert>
      {lead.proposals.length === 0 && <Empty>Nenhuma proposta.</Empty>}
      <ul className="divide-y divide-line text-sm">
        {lead.proposals.map((p) => (
          <li key={p.id} className="py-3">
            <p className="flex flex-wrap items-center gap-2 font-medium">{p.code} · {p.title} <Badge tone={p.status === 'accepted' ? 'good' : p.status === 'rejected' ? 'warn' : 'brand'}>{PROPOSAL_STATUSES[p.status]}</Badge></p>
            <p className="text-xs text-muted">
              {Number(p.total_monthly) > 0 && `${money(p.total_monthly)} por mês `}{Number(p.total_one_time) > 0 && `${money(p.total_one_time)} avulso`}
              {p.valid_until && ` · válida até ${date(p.valid_until)}`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a href={`/api/proposals/${p.id}/pdf`} download className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 text-sm font-medium hover:bg-canvas"><Download size={16} />PDF</a>
              {manage && p.status === 'draft' && (
                <>
                  <Button variant="secondary" onClick={() => setEditing({ proposal: p })}>Editar</Button>
                  <Button variant="secondary" onClick={() => setStatus(p, 'sent', 'Marcar como enviada? Depois disso ela não pode mais ser editada.')}>Marcar como enviada</Button>
                  <Button variant="danger" onClick={() => window.confirm(`Excluir ${p.code}?`) && void run(() => api(`/proposals/${p.id}`, 'DELETE'))}>Excluir</Button>
                </>
              )}
              {manage && p.status === 'sent' && (
                <>
                  <Button variant="secondary" onClick={() => setStatus(p, 'accepted', 'Marcar como aceita?')}>Aceita</Button>
                  <Button variant="secondary" onClick={() => setStatus(p, 'rejected', 'Marcar como recusada?')}>Recusada</Button>
                </>
              )}
              {manage && p.status !== 'draft' && <Button variant="secondary" onClick={() => setEditing({ proposal: p, copy: true })}>Duplicar</Button>}
            </div>
          </li>
        ))}
      </ul>
      {manage && <Button variant="secondary" className="mt-3" onClick={() => setEditing({})}>Nova proposta</Button>}
      {editing && <ProposalModal lead={lead} {...editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function ProposalModal({ lead, proposal, copy, onClose }: { lead: Lead; proposal?: Proposal; copy?: boolean; onClose: () => void }) {
  const refresh = useRefreshCrm()
  const comma = (value: string | number) => String(value).replace('.', ',')
  const [title, setTitle] = useState(proposal?.title ?? `Proposta para ${lead.name}`)
  const [validUntil, setValidUntil] = useState(copy ? '' : (proposal?.valid_until ?? ''))
  const [introduction, setIntroduction] = useState(proposal?.introduction ?? '')
  const [terms, setTerms] = useState(proposal?.terms ?? '')
  const [items, setItems] = useState<ProposalItem[]>(
    proposal?.items.map((i) => ({ ...i, unit_price: comma(i.unit_price) })) ??
      [{ description: lead.service ?? '', quantity: 1, unit_price: comma(lead.estimated_value), billing: lead.billing }],
  )
  const [invalid, setInvalid] = useState('')
  const change = (index: number, patch: Partial<ProposalItem>) => setItems((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  const form = useSubmit(async () => {
    const parsed = items.map((i) => ({ ...i, unit_price: parseAmount(i.unit_price) }))
    if (parsed.some((i) => i.unit_price === null)) return setInvalid('Confira os valores: use o formato 1.500,00.')
    setInvalid('')
    const existing = proposal && !copy
    await api(existing ? `/proposals/${proposal.id}` : `/leads/${lead.id}/proposals`, existing ? 'PATCH' : 'POST',
      { title, valid_until: validUntil || null, introduction, terms, items: parsed })
    await refresh()
    onClose()
  })

  return (
    <Modal title={proposal && !copy ? `Editar ${proposal.code}` : 'Nova proposta'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{invalid || (form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message))}</Alert>
        <Field label="Título" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <Field label="Válida até" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        <TextArea label="Apresentação" value={introduction} onChange={(e) => setIntroduction(e.target.value)} />
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Itens</legend>
          {items.map((item, index) => (
            <div key={index} className="space-y-2 rounded-lg border border-line p-3">
              <Field label="Descrição" value={item.description} onChange={(e) => change(index, { description: e.target.value })} required />
              <div className="grid grid-cols-3 gap-2">
                <Field label="Qtd." type="number" min={1} value={item.quantity} onChange={(e) => change(index, { quantity: Number(e.target.value) })} required />
                <Field label="Unitário (R$)" inputMode="decimal" value={item.unit_price} onChange={(e) => change(index, { unit_price: e.target.value })} required />
                <Select label="Cobrança" value={item.billing} onChange={(e) => change(index, { billing: e.target.value as ProposalItem['billing'] })}>
                  {Object.entries(BILLING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </div>
              {items.length > 1 && <Button variant="danger" onClick={() => setItems((list) => list.filter((_, i) => i !== index))}><Trash2 size={14} />Remover item</Button>}
            </div>
          ))}
          <Button variant="secondary" onClick={() => setItems((list) => [...list, { description: '', quantity: 1, unit_price: '', billing: 'one_time' }])}><Plus size={14} />Adicionar item</Button>
        </fieldset>
        <TextArea label="Condições (pagamento, prazo, reajuste…)" value={terms} onChange={(e) => setTerms(e.target.value)} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
