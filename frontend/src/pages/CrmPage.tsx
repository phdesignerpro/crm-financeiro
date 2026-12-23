import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Bars from '../components/charts'
import { LeadForm, useMoveLead, useRefreshCrm } from '../components/crm'
import Tabs from '../components/Tabs'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import type { Person } from '../lib/clients'
import { SOURCES, type Board, type LeadCard, type Report, type Stage } from '../lib/crm'
import { date, money } from '../lib/format'
import { useSession } from '../lib/session'

export default function CrmPage() {
  const { can } = useSession()
  const navigate = useNavigate()
  const tabs = ['Funil', 'Relatórios', ...(can('crm.settings') ? ['Etapas'] : [])]
  const [tab, setTab] = useState('Funil')
  const [creating, setCreating] = useState(false)

  return (
    <>
      <PageHeader title="CRM comercial" description="Do primeiro contato ao fechamento." action={can('crm.manage') && <Button onClick={() => setCreating(true)}>Novo lead</Button>} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'Funil' && <Funnel />}
      {tab === 'Relatórios' && <Reports />}
      {tab === 'Etapas' && <Stages />}
      {creating && <LeadForm onClose={() => setCreating(false)} onSaved={(lead) => navigate(`/crm/leads/${lead.id}`)} />}
    </>
  )
}

function Funnel() {
  const { can } = useSession()
  const [search, setSearch] = useState('')
  const [owner, setOwner] = useState('')
  const [over, setOver] = useState<number | null>(null)
  const { move, dialog, error } = useMoveLead()
  const owners = useQuery({ queryKey: ['owners'], queryFn: () => api<Person[]>('/crm/owners') })
  const query = useQuery({
    queryKey: ['board', search, owner],
    queryFn: () => api<Board>(`/crm/board?${new URLSearchParams({ search, owner_id: owner })}`),
    placeholderData: keepPreviousData,
  })
  const manage = can('crm.manage')

  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  const { stages, follow_ups } = query.data

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Buscar lead" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select label="Responsável" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Todos</option>
          {owners.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </div>
      <Alert>{error}</Alert>

      {follow_ups.length > 0 && (
        <Card title="Follow-ups para hoje ou atrasados" className="mb-4">
          <ul className="divide-y divide-line text-sm">
            {follow_ups.map((lead) => (
              <li key={lead.id} className="flex flex-wrap gap-x-3 py-2">
                <Link to={`/crm/leads/${lead.id}`} className="font-medium text-brand-ink hover:underline">{lead.name}</Link>
                <span className="text-muted">{lead.follow_up_note}</span>
                <span className="ml-auto tabular-nums text-muted">{date(lead.next_follow_up)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* A rolagem horizontal é só do quadro, não da página. */}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {stages.map((stage) => (
          <section key={stage.id} aria-label={stage.name}
            onDragOver={(e) => { if (manage) { e.preventDefault(); setOver(stage.id) } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null) }}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData('text/plain')); if (id) move(id, stage) }}
            className={`w-64 shrink-0 rounded-2xl border p-2 ${over === stage.id ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}>
            <header className="px-2 pb-2 pt-1">
              <h2 className="flex items-center justify-between text-sm font-semibold">{stage.name}<Badge>{stage.count}</Badge></h2>
              <p className="text-xs tabular-nums text-muted">{money(stage.value)}</p>
            </header>
            <ul className="space-y-2">
              {stage.leads.map((lead) => <CardItem key={lead.id} lead={lead} stages={stages} draggable={manage} onMove={move} />)}
            </ul>
            {stage.count > stage.leads.length && <p className="p-2 text-xs text-muted">Mostrando {stage.leads.length} de {stage.count}. Use a busca.</p>}
          </section>
        ))}
      </div>
      {dialog}
    </>
  )
}

function CardItem({ lead, stages, draggable, onMove }: { lead: LeadCard; stages: Board['stages']; draggable: boolean; onMove: (lead: number, stage: Board['stages'][number]) => void }) {
  return (
    <li draggable={draggable} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(lead.id))}
      className={`rounded-xl border border-line bg-canvas p-3 text-sm ${draggable ? 'cursor-grab' : ''}`}>
      <Link to={`/crm/leads/${lead.id}`} draggable={false} className="font-medium hover:underline">{lead.name}</Link>
      <p className="text-xs text-muted">{[lead.service, lead.owner].filter(Boolean).join(' · ')}</p>
      <p className="mt-1 tabular-nums">{money(lead.estimated_value)}<span className="text-xs text-muted">{lead.billing === 'monthly' ? ' /mês' : ''}</span></p>
      {lead.next_follow_up && <p className={`text-xs ${lead.overdue ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>Follow-up {date(lead.next_follow_up)}</p>}
      {lead.client_id && <Badge tone="good">cliente</Badge>}
      {draggable && (
        // Alternativa ao arrastar, para toque e teclado.
        <select aria-label={`Mover ${lead.name}`} value={lead.stage_id} onChange={(e) => onMove(lead.id, stages.find((s) => s.id === Number(e.target.value))!)}
          className="mt-2 w-full rounded-md border border-line bg-surface px-2 py-1 text-xs">
          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
    </li>
  )
}

const Stat = ({ label, value, hint }: { label: string; value: string | number; hint?: string }) => (
  <Card>
    <p className="text-sm text-muted">{label}</p>
    <p className="mt-1 text-2xl font-semibold">{value}</p>
    {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
  </Card>
)

function Reports() {
  const [range, setRange] = useState({ from: '', to: '' })
  const query = useQuery({ queryKey: ['report', range], queryFn: () => api<Report>(`/crm/report?${new URLSearchParams(range)}`), placeholderData: keepPreviousData })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  const data = query.data

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="De" type="date" value={range.from || data.period.from} onChange={(e) => setRange({ to: range.to || data.period.to, from: e.target.value })} />
        <Field label="Até" type="date" value={range.to || data.period.to} onChange={(e) => setRange({ from: range.from || data.period.from, to: e.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Leads novos" value={data.created} hint="Cadastrados no período" />
        <Stat label="Taxa de conversão" value={data.conversion_rate === null ? '—' : `${data.conversion_rate.toLocaleString('pt-BR')}%`} hint={`${data.won} ganhos e ${data.lost} perdidos no período`} />
        <Stat label="Vendas fechadas" value={money(data.won_value.monthly)} hint={`por mês, mais ${money(data.won_value.one_time)} avulso`} />
        <Stat label="Previsão ponderada" value={money(data.forecast.monthly)} hint={`por mês, mais ${money(data.forecast.one_time)} avulso. ${data.open.count} leads abertos × chance da etapa.`} />
      </div>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Card title="Leads novos por origem">
          {data.by_source.length === 0 ? <Empty>Sem leads no período.</Empty> : <Bars horizontal name="Leads" format={String} data={data.by_source.map((s) => ({ label: SOURCES[s.source], value: s.total }))} />}
        </Card>
        <Card title="Motivos de perda">
          {data.loss_reasons.length === 0 ? <Empty>Nenhuma perda no período.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {data.loss_reasons.map((r) => <li key={r.reason} className="flex justify-between gap-3 py-2"><span>{r.reason}</span><span className="tabular-nums text-muted">{r.total}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}

function Stages() {
  const refresh = useRefreshCrm()
  const query = useQuery({ queryKey: ['stages'], queryFn: () => api<Stage[]>('/crm/stages') })
  const [editing, setEditing] = useState<Stage | 'new' | null>(null)
  const [error, setError] = useState('')
  if (query.isPending) return <Loading />
  const stages = query.data ?? []

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await refresh()
  }
  const swap = (index: number, other: number) => {
    const ids = stages.map((s) => s.id)
    ;[ids[index], ids[other]] = [ids[other], ids[index]]
    void run(() => api('/crm/stages/order', 'PUT', { ids }))
  }

  return (
    <Card title="Etapas do funil" description="A chance de fechamento é usada na previsão de receita.">
      <Alert>{error}</Alert>
      <ul className="divide-y divide-line text-sm">
        {stages.map((s, index) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="font-medium">{s.name}</span>
            <Badge tone={s.kind === 'won' ? 'good' : s.kind === 'lost' ? 'warn' : 'neutral'}>{s.kind === 'won' ? 'fechamento' : s.kind === 'lost' ? 'perda' : `${s.probability}%`}</Badge>
            <span className="ml-auto flex gap-1">
              <Button variant="secondary" aria-label={`Subir ${s.name}`} disabled={index === 0} onClick={() => swap(index, index - 1)}><ArrowUp size={14} /></Button>
              <Button variant="secondary" aria-label={`Descer ${s.name}`} disabled={index === stages.length - 1} onClick={() => swap(index, index + 1)}><ArrowDown size={14} /></Button>
              <Button variant="secondary" onClick={() => setEditing(s)}>Editar</Button>
              {s.kind === 'open' && <Button variant="danger" onClick={() => window.confirm(`Excluir a etapa "${s.name}"?`) && void run(() => api(`/crm/stages/${s.id}`, 'DELETE'))}>Excluir</Button>}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-3" onClick={() => setEditing('new')}>Nova etapa</Button>
      {editing && <StageModal stage={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function StageModal({ stage, onClose }: { stage: Stage | null; onClose: () => void }) {
  const refresh = useRefreshCrm()
  const [name, setName] = useState(stage?.name ?? '')
  const [probability, setProbability] = useState(String(stage?.probability ?? 50))
  const form = useSubmit(async () => {
    await api(stage ? `/crm/stages/${stage.id}` : '/crm/stages', stage ? 'PATCH' : 'POST', { name, probability: Number(probability) })
    await refresh()
    onClose()
  })
  return (
    <Modal title={stage ? 'Editar etapa' : 'Nova etapa'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
        {(!stage || stage.kind === 'open') && <Field label="Chance de fechamento (%)" type="number" min={0} max={100} value={probability} onChange={(e) => setProbability(e.target.value)} error={form.field('probability')} required />}
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
