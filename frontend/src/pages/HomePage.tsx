import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { Card, PageHeader } from '../components/ui'
import { useSession } from '../lib/session'

export default function HomePage() {
  const { user, organization, role, can } = useSession()
  const protected2fa = user.two_factor_enabled

  return (
    <>
      <PageHeader title={`Olá, ${user.name.split(' ')[0]}`} description={`${organization.name} · ${role.name}`} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Segurança da conta">
          <p className="flex items-start gap-3 text-sm">
            {protected2fa ? <ShieldCheck className="shrink-0 text-emerald-500" /> : <ShieldAlert className="shrink-0 text-amber-500" />}
            {protected2fa ? 'A verificação em duas etapas está ativa.' : 'Ative a verificação em duas etapas para proteger os dados da agência.'}
          </p>
          <Link to="/perfil" className="mt-4 inline-block text-sm font-medium text-brand-ink underline">{protected2fa ? 'Ver sessões abertas' : 'Ativar agora'}</Link>
        </Card>
        {can('users.manage') && (
          <Card title="Sua equipe" description="Convide as pessoas e defina o que cada uma pode acessar.">
            <Link to="/usuarios" className="text-sm font-medium text-brand-ink underline">Gerenciar usuários</Link>
          </Card>
        )}
        <Card title="Painel da agência" description="Receitas, clientes, projetos e alertas passam a aparecer aqui a partir da V0.2, conforme cada módulo for homologado." className="md:col-span-2"><></></Card>
      </div>
    </>
  )
}
