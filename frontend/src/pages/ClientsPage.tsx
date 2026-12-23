import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import ClientForm from '../components/ClientForm'
import { Alert, Badge, Button, Empty, Field, Loading, PageHeader, Pager, Select } from '../components/ui'
import { api } from '../lib/api'
import { STATUSES, STATUS_TONES, type ClientRow } from '../lib/clients'
import { date, money } from '../lib/format'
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
      <div>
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
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {query.data.data.map((c) => (
                <li key={c.id} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ background: `hsl(${(c.id * 67) % 360} 60% 50% / 0.14)`, color: `hsl(${(c.id * 67) % 360} 55% 45%)` }}>
                      {c.trade_name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold">{c.trade_name}</p>
                      <p className="truncate text-sm text-muted">{c.segment ?? 'Sem segmento'}</p>
                    </div>
                  </div>
                  <div className="mt-3"><Badge tone={STATUS_TONES[c.status]}>{STATUSES[c.status]}</Badge></div>
                  <p className="mt-3 text-sm text-muted">Serviços contratados</p>
                  <p className="text-sm font-semibold">{c.services.join(' + ') || 'Nenhum'}</p>
                  <p className="mb-3 mt-1 text-xs text-muted">{c.renewal_date ? `Renovação em ${date(c.renewal_date)}` : c.start_date ? `Cliente desde ${date(c.start_date)}` : ''}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="text-sm font-bold tabular-nums">{c.monthly !== undefined && Number(c.monthly) > 0 ? `${money(c.monthly)}/mês` : ''}</span>
                    <Link to={`/clientes/${c.id}`} className="text-sm font-semibold text-brand-ink hover:underline">Ver detalhes</Link>
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={query.data.current_page} last={query.data.last_page} onChange={setPage} />
          </>
        )}
      </div>
      {creating && <ClientForm onClose={() => setCreating(false)} onSaved={(c) => navigate(`/clientes/${c.id}`)} />}
    </>
  )
}
