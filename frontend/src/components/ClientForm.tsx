import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { STATUSES, type Client, type Person } from '../lib/clients'
import { Alert, Button, Field, Modal, Select, TextArea, useSubmit } from './ui'

export default function ClientForm({ client, onClose, onSaved }: { client?: Client; onClose: () => void; onSaved: (client: Client) => void }) {
  const queryClient = useQueryClient()
  const assignees = useQuery({ queryKey: ['assignees'], queryFn: () => api<Person[]>('/clients/assignees') })
  const [data, setData] = useState({
    trade_name: client?.trade_name ?? '',
    legal_name: client?.legal_name ?? '',
    document: client?.document ?? '',
    segment: client?.segment ?? '',
    status: client?.status ?? 'onboarding',
    start_date: client?.start_date ?? '',
    renewal_date: client?.renewal_date ?? '',
    notes: client?.notes ?? '',
  })
  const [responsibles, setResponsibles] = useState(client?.responsibles.map((r) => r.id) ?? [])

  const form = useSubmit(async () => {
    const saved = await api<Client>(client ? `/clients/${client.id}` : '/clients', client ? 'PATCH' : 'POST', { ...data, responsible_ids: responsibles })
    await Promise.all(['clients', 'client', 'activities', 'dashboard'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
    onSaved(saved)
  })
  const bind = (key: keyof typeof data) => ({
    value: data[key],
    onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }),
    error: form.field(key),
  })

  return (
    <Modal title={client ? 'Editar cliente' : 'Novo cliente'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message ?? form.field('responsible_ids')}</Alert>
        <Field label="Nome fantasia" {...bind('trade_name')} required />
        <Field label="Razão social" {...bind('legal_name')} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="CPF ou CNPJ (opcional)" {...bind('document')} />
          <Field label="Segmento" {...bind('segment')} />
          <Select label="Status" value={data.status} onChange={(e) => setData({ ...data, status: e.target.value as Client['status'] })}>
            {Object.entries(STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Field label="Início do contrato" type="date" {...bind('start_date')} />
          <Field label="Renovação" type="date" {...bind('renewal_date')} />
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Responsáveis internos</legend>
          <div className="flex flex-wrap gap-x-4">
            {assignees.data?.map((person) => (
              <label key={person.id} className="flex items-center gap-2 py-0.5 text-sm">
                <input type="checkbox" className="accent-brand" checked={responsibles.includes(person.id)}
                  onChange={(e) => setResponsibles((list) => (e.target.checked ? [...list, person.id] : list.filter((id) => id !== person.id)))} />
                {person.name}
              </label>
            ))}
          </div>
        </fieldset>
        <TextArea label="Anotações" {...bind('notes')} maxLength={5000} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
