import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import AppLayout from './components/AppLayout'
import { Alert, Button, Loading } from './components/ui'
import './index.css'
import { api, ApiError } from './lib/api'
import { SessionContext, useMeQuery, useResetSession, useSession } from './lib/session'
import AuditPage from './pages/AuditPage'
import { ForgotPasswordPage, InvitationPage, LoginPage, ResetPasswordPage } from './pages/AuthPages'
import OrganizationPage from './pages/OrganizationPage'
import ProfilePage from './pages/ProfilePage'
import RolesPage from './pages/RolesPage'
import UsersPage from './pages/UsersPage'

// Carregamento sob demanda: a biblioteca de gráficos só baixa quando o painel é aberto.
const HomePage = lazy(() => import('./pages/HomePage'))
const ClientsPage = lazy(() => import('./pages/ClientsPage'))
const ClientPage = lazy(() => import('./pages/ClientPage'))
const ServicesPage = lazy(() => import('./pages/ServicesPage'))
const CrmPage = lazy(() => import('./pages/CrmPage'))
const LeadPage = lazy(() => import('./pages/LeadPage'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'))
const ProjectPage = lazy(() => import('./pages/ProjectPage'))
const FinancePage = lazy(() => import('./pages/FinancePage'))
const SocialPage = lazy(() => import('./pages/SocialPage'))
const TrafficPage = lazy(() => import('./pages/TrafficPage'))
const SitesPage = lazy(() => import('./pages/SitesPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const IntelligencePage = lazy(() => import('./pages/IntelligencePage'))
const PublicReportPage = lazy(() => import('./pages/PublicReportPage'))
const ApprovalPage = lazy(() => import('./pages/ApprovalPage'))

// Sem polling e sem recarregar ao focar a janela: o usuário não gera consultas à toa.
const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 30_000 } } })

// Sessão expirada em qualquer chamada leva de volta ao login.
client.getQueryCache().config.onError = (error, query) => {
  if (error instanceof ApiError && error.status === 401 && query.queryKey[0] !== 'me') void client.resetQueries()
}

function Protected() {
  const me = useMeQuery()
  const reset = useResetSession()

  if (me.isPending) return <Loading />
  if (me.isError) {
    if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/entrar" replace />
    return (
      <div className="mx-auto max-w-sm space-y-4 p-8">
        <Alert>{me.error.message}</Alert>
        <Button onClick={async () => { await api('/auth/logout', 'POST').catch(() => {}); await reset() }}>Sair</Button>
        <Button variant="secondary" onClick={() => me.refetch()}>Tentar novamente</Button>
      </div>
    )
  }

  return (
    <SessionContext.Provider value={me.data}>
      <AppLayout key={me.data.organization.id} />
    </SessionContext.Provider>
  )
}

function GuestOnly({ children }: { children: ReactNode }) {
  const me = useMeQuery()
  if (me.isPending) return <Loading />
  return me.data ? <Navigate to="/" replace /> : <>{children}</>
}

/** Só esconde a tela; a autorização de verdade é feita no backend. */
function Can({ permission, children }: { permission: string; children: ReactNode }) {
  return useSession().can(permission) ? <>{children}</> : <Navigate to="/" replace />
}

const router = createBrowserRouter([
  { path: '/entrar', element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: '/esqueci-senha', element: <GuestOnly><ForgotPasswordPage /></GuestOnly> },
  { path: '/redefinir-senha', element: <ResetPasswordPage /> },
  { path: '/convite', element: <InvitationPage /> },
  { path: '/relatorio', element: <Suspense fallback={<Loading />}><PublicReportPage /></Suspense> },
  { path: '/aprovar', element: <Suspense fallback={<Loading />}><ApprovalPage /></Suspense> },
  {
    element: <Protected />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/clientes', element: <Can permission="clients.view"><ClientsPage /></Can> },
      { path: '/clientes/:id', element: <Can permission="clients.view"><ClientPage /></Can> },
      { path: '/servicos', element: <Can permission="clients.view"><ServicesPage /></Can> },
      { path: '/crm', element: <Can permission="crm.view"><CrmPage /></Can> },
      { path: '/crm/leads/:id', element: <Can permission="crm.view"><LeadPage /></Can> },
      { path: '/projetos', element: <Can permission="projects.view"><ProjectsPage /></Can> },
      { path: '/projetos/:id', element: <Can permission="projects.view"><ProjectPage /></Can> },
      { path: '/tarefas', element: <Can permission="projects.view"><TasksPage /></Can> },
      { path: '/financeiro', element: <Can permission="finance.view"><FinancePage /></Can> },
      { path: '/social', element: <Can permission="social.view"><SocialPage /></Can> },
      { path: '/trafego', element: <Can permission="traffic.view"><TrafficPage /></Can> },
      { path: '/sites', element: <Can permission="sites.view"><SitesPage /></Can> },
      { path: '/relatorios', element: <Can permission="reports.view"><ReportsPage /></Can> },
      { path: '/inteligencia', element: <Can permission="ai.manage"><IntelligencePage /></Can> },
      { path: '/integracoes', element: <Can permission="integrations.manage"><IntegrationsPage /></Can> },
      { path: '/perfil', element: <ProfilePage /> },
      { path: '/usuarios', element: <Can permission="users.view"><UsersPage /></Can> },
      { path: '/funcoes', element: <Can permission="roles.view"><RolesPage /></Can> },
      { path: '/organizacao', element: <Can permission="organization.view"><OrganizationPage /></Can> },
      { path: '/auditoria', element: <Can permission="audit.view"><AuditPage /></Can> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
