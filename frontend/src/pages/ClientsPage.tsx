import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import ClientForm from '../components/ClientForm'
import { Alert, Badge, Button, Card, Empty, Field, Loading, PageHeader, Pager, Select } from '../components/ui'
import { api } from '../lib/api'
import { STATUSES, STATUS_TONES, type ClientRow } from '../lib/clients'
import { date } from '../lib/format'
import { useSession } from '../lib/session'
import type { Paginated } from '../lib/types'

export default function ClientsPage() {
  const { can } = useSession()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)
  const query = useQuery({
    queryKey: ['clients', search, status, page],
    queryFn: () => api<Paginated<ClientRow>>(`/clients?${new URLSearchParams({ search, status, page: String(page) })}`),
    placeholderData: keepPreviousData,
  })

  return (
    <>
      <PageHeader title="Clientes" description="Cadastro e acompanhamento dos clientes da agência." action={can('clients.manage') && <Button onClick={() => setCreating(true)}>Novo cliente</Button>} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,20rem)_12rem]">
          <Field label="Buscar por nome ou documento" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
          <Select label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">Todos</option>
            {Object.entries(STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        </div>
        {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : query.data.total === 0 ? (
          <Empty>{search || status ? 'Nenhum cliente encontrado com esses filtros.' : 'Nenhum cliente cadastrado ainda.'}</Empty>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-medium">Cliente</th><th className="py-2 pr-4 font-medium">Segmento</th><th className="py-2 pr-4 font-medium">Status</th><th className="py-2 pr-4 font-medium">Início</th><th className="py-2 font-medium">Renovação</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((c) => (
                    <tr key={c.id} className="border-b border-line last:border-0">
                      <td className="py-2.5 pr-4"><Link to={`/clientes/${c.id}`} className="font-medium text-brand-ink underline-offset-2 hover:underline">{c.trade_name}</Link></td>
                      <td className="py-2.5 pr-4 text-muted">{c.segment ?? '—'}</td>
                      <td className="py-2.5 pr-4"><Badge tone={STATUS_TONES[c.status]}>{STATUSES[c.status]}</Badge></td>
                      <td className="py-2.5 pr-4 tabular-nums text-muted">{date(c.start_date)}</td>
                      <td className="py-2.5 tabular-nums text-muted">{date(c.renewal_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={query.data.current_page} last={query.data.last_page} onChange={setPage} />
          </>
        )}
      </Card>
      {creating && <ClientForm onClose={() => setCreating(false)} onSaved={(c) => navigate(`/clientes/${c.id}`)} />}
    </>
  )
}
