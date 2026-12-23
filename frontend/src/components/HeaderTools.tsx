import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Square, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../lib/api'
import type { Notices, Running } from '../lib/projects'
import { formatDateTime, useSession } from '../lib/session'

/** Cronômetro ativo e avisos, visíveis em qualquer tela. */
export default function HeaderTools() {
  const { can, organization } = useSession()
  const client = useQueryClient()
  const { pathname, search } = useLocation()
  const [open, setOpen] = useState(false)
  const [, tick] = useState(0)
  const notices = useQuery({ queryKey: ['notices'], queryFn: () => api<Notices>('/notices'), refetchInterval: 60_000 })
  const timer = useQuery({ queryKey: ['timer'], queryFn: () => api<Running>('/timer'), enabled: can('projects.view'), refetchInterval: 60_000 })
  const running = timer.data?.running

  useEffect(() => setOpen(false), [pathname, search])
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(id)
  }, [running])

  const toggle = async () => {
    setOpen(!open)
    if (!open && notices.data?.unread) {
      await api('/notices/read', 'POST')
      await client.invalidateQueries({ queryKey: ['notices'] })
    }
  }
  const stop = async () => {
    await api('/timer/stop', 'POST')
    await Promise.all(['timer', 'task', 'project'].map((key) => client.invalidateQueries({ queryKey: [key] })))
  }

  return (
    <>
      {running && (
        <span className="flex items-center gap-2 rounded-lg bg-brand-soft px-2 py-1 text-sm text-brand-ink">
          <Timer size={14} />
          <Link to={`/projetos/${running.project_id}?tarefa=${running.task_id}`} className="hidden max-w-40 truncate md:block">{running.title}</Link>
          <span className="tabular-nums">{Math.floor((Date.now() - Date.parse(running.started_at)) / 60000)} min</span>
          <button type="button" onClick={stop} aria-label="Parar cronômetro"><Square size={14} /></button>
        </span>
      )}
      <div className="relative">
        <button type="button" onClick={toggle} aria-expanded={open} aria-label={`Avisos${notices.data?.unread ? ` (${notices.data.unread} novos)` : ''}`} className="relative rounded-lg p-2 hover:bg-canvas">
          <Bell size={18} />
          {!!notices.data?.unread && <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] leading-4 text-white">{notices.data.unread}</span>}
        </button>
        {open && (
          <ul className="fixed inset-x-2 top-16 z-30 max-h-96 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-80">
            {notices.data?.items.length === 0 && <li className="p-3 text-sm text-muted">Nenhum aviso.</li>}
            {notices.data?.items.map((n) => (
              <li key={n.id}>
                <Link to={n.link} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm hover:bg-canvas">
                  {n.title}<span className="block text-xs text-muted">{formatDateTime(n.created_at, organization.timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
