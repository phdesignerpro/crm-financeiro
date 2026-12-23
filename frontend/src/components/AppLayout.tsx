import { BarChart3, Briefcase, Building2, CalendarDays, CheckSquare, FolderKanban, Globe, History, KeyRound, LayoutDashboard, Plug, LogOut, Menu, Megaphone, Moon, Sparkles, Sun, Target, UserRound, Users, Wallet, X, type LucideIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { api } from '../lib/api'
import HeaderTools from './HeaderTools'
import QuickSearch from './QuickSearch'
import { Loading } from './ui'
import { useResetSession, useSession } from '../lib/session'
import { useTheme } from '../lib/theme'

type NavItem = { to: string; label: string; icon: LucideIcon; permission?: string }

const groups: { title: string; links: NavItem[] }[] = [
  { title: 'Gerenciamento', links: [
    { to: '/', label: 'Visão geral', icon: LayoutDashboard },
    { to: '/clientes', label: 'Clientes', icon: UserRound, permission: 'clients.view' },
    { to: '/crm', label: 'CRM comercial', icon: Target, permission: 'crm.view' },
    { to: '/projetos', label: 'Projetos', icon: FolderKanban, permission: 'projects.view' },
    { to: '/tarefas', label: 'Tarefas', icon: CheckSquare, permission: 'projects.view' },
  ] },
  { title: 'Operação', links: [
    { to: '/social', label: 'Social media', icon: CalendarDays, permission: 'social.view' },
    { to: '/trafego', label: 'Tráfego pago', icon: Megaphone, permission: 'traffic.view' },
    { to: '/sites', label: 'Sites e landing pages', icon: Globe, permission: 'sites.view' },
    { to: '/financeiro', label: 'Financeiro', icon: Wallet, permission: 'finance.view' },
    { to: '/relatorios', label: 'Relatórios', icon: BarChart3, permission: 'reports.view' },
  ] },
  { title: 'Sistema', links: [
    { to: '/inteligencia', label: 'Intelligence', icon: Sparkles, permission: 'ai.manage' },
    { to: '/integracoes', label: 'Integrações', icon: Plug, permission: 'integrations.manage' },
    { to: '/servicos', label: 'Serviços', icon: Briefcase, permission: 'clients.view' },
    { to: '/usuarios', label: 'Usuários', icon: Users, permission: 'users.view' },
    { to: '/funcoes', label: 'Funções e permissões', icon: KeyRound, permission: 'roles.view' },
    { to: '/organizacao', label: 'Organização', icon: Building2, permission: 'organization.view' },
    { to: '/auditoria', label: 'Auditoria', icon: History, permission: 'audit.view' },
  ] },
]

export default function AppLayout() {
  const { user, organization, organizations, role, can } = useSession()
  const reset = useResetSession()
  const { dark, toggle } = useTheme()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    document.documentElement.style.setProperty('--brand', organization.primary_color)
  }, [organization.primary_color])

  const logout = async () => {
    await api('/auth/logout', 'POST').catch(() => {})
    await reset()
  }

  const switchTo = async (id: number) => {
    await api('/organizations/switch', 'POST', { organization_id: id })
    await reset()
  }

  const item = 'flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium'
  const visible = groups.map((g) => ({ ...g, links: g.links.filter((l) => !l.permission || can(l.permission)) })).filter((g) => g.links.length)
  const pages = visible.flatMap((g) => g.links)
  const current = pages.find((l) => (l.to === '/' ? pathname === '/' : pathname.startsWith(l.to)))?.label ?? (pathname === '/perfil' ? 'Perfil' : '')
  const myTasks = useQuery({ queryKey: ['tasks', 'mine=1&open=1'], queryFn: () => api<{ total: number }>('/tasks?mine=1&open=1'), enabled: can('projects.view') })
  const today = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: organization.timezone }).format(new Date())

  return (
    <div className="min-h-screen lg:pl-64">
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-graphite text-zinc-300 transition-transform lg:visible lg:translate-x-0 ${open ? 'translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="flex items-center gap-3 px-5 pb-4 pt-5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-sm font-extrabold text-white">PH</span>
          <div>
            <p className="text-xl font-extrabold leading-none tracking-tight text-white">studio</p>
            <p className="mt-1 text-[10px] uppercase tracking-widest text-zinc-500">Agency management</p>
          </div>
          <button type="button" className="ml-auto lg:hidden" onClick={() => setOpen(false)} aria-label="Fechar menu"><X size={18} /></button>
        </div>

        <div className="mx-3 mb-2 flex items-center gap-3 rounded-xl border border-white/10 p-2.5">
          {organization.logo_url
            ? <img src={organization.logo_url} alt="" className="h-9 w-9 rounded-lg bg-white object-contain" />
            : <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-sm font-bold text-white">{organization.name.charAt(0).toUpperCase()}</span>}
          <div className="min-w-0 flex-1">
            {organizations.length > 1 ? (
              <select aria-label="Organização ativa" value={organization.id} onChange={(e) => switchTo(Number(e.target.value))} className="w-full bg-transparent text-sm font-semibold text-white">
                {organizations.map((o) => <option key={o.id} value={o.id} className="text-black">{o.name}</option>)}
              </select>
            ) : <p className="truncate text-sm font-semibold text-white">{organization.name}</p>}
            <p className="text-xs text-zinc-500">Minha agência</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visible.map((group) => (
            <div key={group.title} className="mt-3 space-y-0.5">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">{group.title}</p>
              {group.links.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `${item} ${isActive ? 'bg-brand/25 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}>
                  <Icon size={17} />{label}
                  {to === '/tarefas' && !!myTasks.data?.total && <span className="ml-auto rounded-md bg-white/10 px-1.5 text-xs">{myTasks.data.total}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-2 border-t border-white/10 p-3">
          <Link to="/perfil" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 hover:bg-white/5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold text-white">{user.name.charAt(0).toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
              <span className="block truncate text-xs text-zinc-500">{role.name}</span>
            </span>
          </Link>
          <button type="button" onClick={toggle} className="rounded-lg p-2 hover:bg-white/10" aria-label={dark ? 'Usar modo claro' : 'Usar modo escuro'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button type="button" onClick={logout} className="rounded-lg p-2 hover:bg-white/10" aria-label="Sair" title="Sair"><LogOut size={17} /></button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface px-4 sm:px-8">
        <button type="button" className="rounded-lg p-2 hover:bg-canvas lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button>
        <p className="hidden text-sm text-muted md:block">Workspace <span className="mx-2">/</span><strong className="text-ink">{current}</strong></p>
        <div className="ml-auto flex items-center gap-2">
          <QuickSearch pages={pages} />
          <HeaderTools />
          <span className="hidden text-sm text-muted xl:block">{today}</span>
        </div>
      </header>

      <main className={`mx-auto p-4 sm:p-8 ${pathname === '/crm' || pathname === '/tarefas' || pathname.startsWith('/projetos') ? 'max-w-none' : 'max-w-7xl'}`}><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
    </div>
  )
}
