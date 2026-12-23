import { BarChart3, Briefcase, Building2, CalendarDays, FolderKanban, Globe, History, KeyRound, LayoutDashboard, LogOut, Menu, Megaphone, Moon, Sparkles, Sun, Target, UserRound, Users, Wallet, X, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { api } from '../lib/api'
import HeaderTools from './HeaderTools'
import { Loading } from './ui'
import { useResetSession, useSession } from '../lib/session'
import { useTheme } from '../lib/theme'

const links: { to: string; label: string; icon: LucideIcon; permission?: string }[] = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/clientes', label: 'Clientes', icon: UserRound, permission: 'clients.view' },
  { to: '/crm', label: 'CRM comercial', icon: Target, permission: 'crm.view' },
  { to: '/projetos', label: 'Projetos', icon: FolderKanban, permission: 'projects.view' },
  { to: '/social', label: 'Social media', icon: CalendarDays, permission: 'social.view' },
  { to: '/trafego', label: 'Tráfego pago', icon: Megaphone, permission: 'traffic.view' },
  { to: '/sites', label: 'Sites', icon: Globe, permission: 'sites.view' },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet, permission: 'finance.view' },
  { to: '/servicos', label: 'Serviços', icon: Briefcase, permission: 'clients.view' },
  { to: '/usuarios', label: 'Usuários', icon: Users, permission: 'users.view' },
  { to: '/funcoes', label: 'Funções e permissões', icon: KeyRound, permission: 'roles.view' },
  { to: '/organizacao', label: 'Organização', icon: Building2, permission: 'organization.view' },
  { to: '/auditoria', label: 'Auditoria', icon: History, permission: 'audit.view' },
]

const upcoming: [string, LucideIcon, string][] = [
  ['Intelligence', Sparkles, '0.9'],
  ['Relatórios', BarChart3, '0.9'],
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

  const item = 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm'

  return (
    <div className="min-h-screen lg:pl-64">
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-graphite text-zinc-300 transition-transform lg:visible lg:translate-x-0 ${open ? 'translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="flex items-center gap-3 px-5 py-5">
          {organization.logo_url
            ? <img src={organization.logo_url} alt="" className="h-9 w-9 rounded-lg bg-white object-contain" />
            : <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-sm font-bold text-white">PH</span>}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">PH Growth Studio</p>
            <p className="truncate text-xs text-zinc-400">{organization.name}</p>
          </div>
          <button type="button" className="ml-auto lg:hidden" onClick={() => setOpen(false)} aria-label="Fechar menu"><X size={18} /></button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {links.filter((l) => !l.permission || can(l.permission)).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `${item} ${isActive ? 'bg-brand text-white' : 'hover:bg-white/5'}`}>
              <Icon size={18} />{label}
            </NavLink>
          ))}
          <p className="px-3 pb-1 pt-5 text-xs font-medium text-zinc-500">Próximas versões</p>
          {upcoming.map(([label, Icon, version]) => (
            <span key={label} aria-disabled="true" className={`${item} py-1.5 text-zinc-500`}>
              <Icon size={16} />{label}<span className="ml-auto text-xs">V{version}</span>
            </span>
          ))}
        </nav>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
        <button type="button" className="rounded-lg p-2 hover:bg-canvas lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button>
        {organizations.length > 1 && (
          <select aria-label="Organização ativa" value={organization.id} onChange={(e) => switchTo(Number(e.target.value))} className="max-w-48 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
            {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        <div className="ml-auto flex items-center gap-1">
          <HeaderTools />
          <button type="button" onClick={toggle} className="rounded-lg p-2 hover:bg-canvas" aria-label={dark ? 'Usar modo claro' : 'Usar modo escuro'}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Link to="/perfil" className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-canvas">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">{user.name.charAt(0).toUpperCase()}</span>
            <span className="hidden text-left sm:block">
              <span className="block text-sm font-medium leading-tight">{user.name}</span>
              <span className="block text-xs text-muted">{role.name}</span>
            </span>
          </Link>
          <button type="button" onClick={logout} className="rounded-lg p-2 hover:bg-canvas" aria-label="Sair" title="Sair"><LogOut size={18} /></button>
        </div>
      </header>

      <main className={`mx-auto p-4 sm:p-6 ${pathname === '/crm' || pathname.startsWith('/projetos') ? 'max-w-none' : 'max-w-6xl'}`}><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
    </div>
  )
}
