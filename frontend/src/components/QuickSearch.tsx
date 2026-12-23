import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api'
import type { ClientRow } from '../lib/clients'
import { useSession } from '../lib/session'
import type { Paginated } from '../lib/types'
import { Modal } from './ui'

/** Busca rápida (Ctrl K): telas do sistema e clientes. */
export default function QuickSearch({ pages }: { pages: { to: string; label: string }[] }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const clients = useQuery({
    queryKey: ['clients', term, '', 1],
    queryFn: () => api<Paginated<ClientRow>>(`/clients?${new URLSearchParams({ search: term })}`),
    enabled: open && can('clients.view') && term.length >= 2,
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const close = () => { setOpen(false); setTerm('') }
  const go = (to: string) => { close(); navigate(to) }
  const results = [
    ...pages.filter((p) => p.label.toLowerCase().includes(term.toLowerCase())),
    ...(term.length >= 2 ? (clients.data?.data ?? []).slice(0, 6).map((c) => ({ to: `/clientes/${c.id}`, label: `Cliente: ${c.trade_name}` })) : []),
  ]

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Buscar" className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 text-sm text-muted sm:w-56">
        <Search size={15} /><span className="hidden sm:inline">Buscar</span><kbd className="ml-auto hidden rounded border border-line bg-surface px-1.5 text-xs sm:inline">Ctrl K</kbd>
      </button>
      {open && (
        <Modal title="Buscar" onClose={close}>
          <form onSubmit={(e) => { e.preventDefault(); if (results[0]) go(results[0].to) }}>
            <input autoFocus aria-label="O que procura?" placeholder="Tela ou nome do cliente" value={term} onChange={(e) => setTerm(e.target.value)} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
          </form>
          <ul className="mt-2 max-h-72 overflow-y-auto">
            {results.map((r) => <li key={r.to}><button type="button" onClick={() => go(r.to)} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-canvas">{r.label}</button></li>)}
            {results.length === 0 && <li className="p-3 text-sm text-muted">Nada encontrado.</li>}
          </ul>
        </Modal>
      )}
    </>
  )
}
