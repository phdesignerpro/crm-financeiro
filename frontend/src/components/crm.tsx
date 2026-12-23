import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { BILLING, type CatalogService, type Person } from '../lib/clients'
import { SOURCES, type Lead, type Stage } from '../lib/crm'
import { parseAmount } from '../lib/format'
import { Alert, Button, Field, Modal, Select, TextArea, useSubmit } from './ui'

/** Recarrega tudo o que depende do funil. */
export function useRefreshCrm() {
  const client = useQueryClient()
  return () => Promise.all(['board', 'lead', 'report', 'stages', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

/** Move um lead; quando a etapa é de perda, pede o motivo antes. */
export function useMoveLead() {
  const refresh = useRefreshCrm()
  const [losing, setLosing] = useState<{ lead: number; stage: number } | null>(null)
  const [error, setError] = useState('')

  const send = async (lead: number, stage: number, lost_reason?: string) => {
    setError('')
    try {
      await api(`/leads/${lead}/move`, 'POST', { stage_id: stage, lost_reason })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível mover o lead.')
    }
    await refresh()
  }
  const move = (lead: number, stage: Pick<Stage, 'id' | 'kind'>) => (stage.kind === 'lost' ? setLosing({ lead, stage: stage.id }) : void send(lead, stage.id))
  const dialog = losing && <LostModal onClose={() => setLosing(null)} onConfirm={async (reason) => { await send(losing.lead, losing.stage, reason); setLosing(null) }} />

  return { move, dialog, error }
}

function LostModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const form = useSubmit(() => onConfirm(reason))
  return (
    <Modal title="Motivo da perda" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Field label="Por que o negócio foi perdido?" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} required autoFocus />
        <Button type="submit" disabled={form.busy}>Marcar como perdido</Button>
      </form>
    </Modal>
  )
}

export function LeadForm({ lead, onClose, onSaved }: { lead?: Lead; onClose: () => void; onSaved: (lead: Lead) => void }) {
  const refresh = useRefreshCrm()
  const services = useQuery({ queryKey: ['services'], queryFn: () => api<CatalogService[]>('/services'), retry: false })
  const owners = useQuery({ queryKey: ['owners'], queryFn: () => api<Person[]>('/crm/owners') })
  const [data, setData] = useState({
    name: lead?.name ?? '', contact_name: lead?.contact_name ?? '', email: lead?.email ?? '', phone: lead?.phone ?? '',
    source: lead?.source ?? 'referral', service_id: String(lead?.service_id ?? ''), estimated_value: lead?.estimated_value.replace('.', ',') ?? '',
    billing: lead?.billing ?? 'monthly', owner_id: String(lead?.owner_id ?? ''), next_follow_up: lead?.next_follow_up ?? '',
    follow_up_note: lead?.follow_up_note ?? '', notes: lead?.notes ?? '',
  })
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const amount = parseAmount(data.estimated_value || '0')
    if (amount === null) return setInvalid('Informe um valor como 1.500,00.')
    setInvalid('')
    const saved = await api<Lead>(lead ? `/leads/${lead.id}` : '/leads', lead ? 'PATCH' : 'POST', {
      ...data, estimated_value: amount, service_id: data.service_id || null, owner_id: data.owner_id || null, next_follow_up: data.next_follow_up || null,
    })
    await refresh()
    onSaved(saved)
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }), error: form.field(key) })

  return (
    <Modal title={lead ? 'Editar lead' : 'Novo lead'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Empresa ou nome do lead" {...bind('name')} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pessoa de contato" {...bind('contact_name')} />
          <Field label="Telefone" type="tel" {...bind('phone')} />
          <Field label="E-mail" type="email" {...bind('email')} />
          <Select label="Origem" {...bind('source')}>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select label="Serviço de interesse" {...bind('service_id')}>
            <option value="">Não definido</option>
            {services.data?.filter((s) => s.is_active || s.id === lead?.service_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select label="Responsável" {...bind('owner_id')}>
            <option value="">Sem responsável</option>
            {owners.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
          <Field label="Valor estimado (R$)" inputMode="decimal" {...bind('estimated_value')} error={invalid || form.field('estimated_value')} />
          <Select label="Cobrança" {...bind('billing')}>{Object.entries(BILLING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Field label="Próximo follow-up" type="date" {...bind('next_follow_up')} />
          <Field label="O que fazer no follow-up" {...bind('follow_up_note')} />
        </div>
        <TextArea label="Anotações" {...bind('notes')} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
