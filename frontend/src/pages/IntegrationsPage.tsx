import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import GoogleIntegration from '../components/GoogleIntegration'
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime, useSession } from '../lib/session'

interface Integrations {
  meta: { token_hint: string; account_name: string | null; sync_every: number } | null
  lead_events: Record<string, string>
  clients: { id: number; name: string }[]
  channels: { client_id: number; page_id: string; page_name: string; ig_username: string | null }[]
  accounts: { id: number; client_id: number; name: string; external_id: string; lead_event: string; synced_at: string | null; sync_error: string | null }[]
}
interface Assets { ad_accounts: { id: string; name: string; currency: string | null }[]; pages: { id: string; name: string; instagram: string | null }[] }

const problem = (e: unknown) => Object.values((e as { errors?: Record<string, string[]> }).errors ?? {})[0]?.[0] ?? (e instanceof Error ? e.message : 'Falha inesperada.')

export default function IntegrationsPage() {
  const query = useQuery({ queryKey: ['integrations'], queryFn: () => api<Integrations>('/integrations') })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  return (
    <>
      <PageHeader title="Integrações" description="Meta: publicar no Instagram e Facebook e puxar os resultados do Meta Ads. Google: puxar os resultados do Google Ads." />
      <Connection data={query.data} />
      {query.data.meta && <Clients data={query.data} />}
      <GoogleIntegration clients={query.data.clients} />
    </>
  )
}

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['integrations', 'ad-accounts', 'post'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

function Connection({ data }: { data: Integrations }) {
  const refresh = useRefresh()
  const [token, setToken] = useState('')
  const [secret, setSecret] = useState('')
  const [every, setEvery] = useState(String(data.meta?.sync_every ?? 24))
  const [saved, setSaved] = useState(false)
  const form = useSubmit(async () => {
    setSaved(false)
    await api('/integrations/meta', 'PUT', { token: token || null, app_secret: secret || null, sync_every: Number(every) })
    setToken(''); setSecret(''); setSaved(true)
    await refresh()
  })

  return (
    <Card title="Conexão com a Meta" description={data.meta ? `Conectado como ${data.meta.account_name || 'usuário do sistema'} (token termina em ${data.meta.token_hint}).` : 'Ainda não conectado.'}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message)}</Alert>
        {saved && <Alert tone="info">Conexão testada e salva.</Alert>}
        <Field label="Token de acesso" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required={!data.meta} placeholder={data.meta ? 'Preencha só para trocar' : 'Cole o token do usuário do sistema'} />
        <Field label="Chave secreta do app (recomendado)" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={data.meta ? 'Preencha só para trocar' : ''} />
        <Select label="Atualizar os anúncios automaticamente" value={every} onChange={(e) => setEvery(e.target.value)}>
          <option value="6">A cada 6 horas</option><option value="12">A cada 12 horas</option><option value="24">Uma vez por dia</option><option value="0">Só quando eu pedir</option>
        </Select>
        <div className="flex gap-2">
          <Button type="submit" disabled={form.busy}>{form.busy ? 'Testando…' : 'Testar e salvar'}</Button>
          {data.meta && <Button type="button" variant="danger" onClick={() => window.confirm('Desconectar a Meta? As publicações automáticas param.') && void api('/integrations/meta', 'DELETE').then(refresh)}>Desconectar</Button>}
        </div>
      </form>
      <details className="mt-4 text-sm text-muted">
        <summary className="cursor-pointer">Como gerar o token</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Em business.facebook.com, abra as configurações do portfólio empresarial da agência.</li>
          <li>Em "Usuários do sistema", crie um e atribua a ele o app, as contas de anúncios e as Páginas (com o Instagram) dos clientes.</li>
          <li>Gere o token com: ads_read, business_management, pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish e instagram_manage_contents (para apagar posts do Instagram).</li>
          <li>A chave secreta está no painel do app, em Configurações &gt; Básico.</li>
        </ol>
        <p className="mt-2">Os nomes dos menus podem mudar. A Meta pode exigir verificação da empresa e análise do app.</p>
      </details>
    </Card>
  )
}

function Clients({ data }: { data: Integrations }) {
  const { organization } = useSession()
  const refresh = useRefresh()
  const [client, setClient] = useState('')
  const [page, setPage] = useState('')
  const [account, setAccount] = useState('')
  const [lead, setLead] = useState('message')
  const [error, setError] = useState('')
  const assets = useQuery({ queryKey: ['meta-assets'], queryFn: () => api<Assets>('/integrations/meta/assets'), retry: false, staleTime: 60_000 })
  const channel = data.channels.find((c) => String(c.client_id) === client)
  const linked = data.accounts.filter((a) => String(a.client_id) === client)

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(problem(e)) }
    await refresh()
  }

  return (
    <Card title="Vincular clientes" description="Escolha o cliente e ligue a Página (com o Instagram) e a conta de anúncios dele." className="mt-4">
      <div className="space-y-4 text-sm">
        <Alert>{error || (assets.isError ? problem(assets.error) : '')}</Alert>
        <Select label="Cliente" value={client} onChange={(e) => { setClient(e.target.value); setPage(''); setAccount('') }}>
          <option value="">Escolha</option>
          {data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        {assets.isPending && <Loading />}
        {client && assets.data && (
          <>
            {channel && (
              <p className="flex flex-wrap items-center gap-2">Página: <strong>{channel.page_name}</strong> · Instagram: {channel.ig_username ? `@${channel.ig_username}` : 'não vinculado'}
                <Button variant="danger" onClick={() => void run(() => api(`/integrations/meta/page/${client}`, 'DELETE'))}>Desvincular</Button>
              </p>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-60 flex-1">
                <Select label={channel ? 'Trocar a Página' : 'Página'} value={page} onChange={(e) => setPage(e.target.value)}>
                  <option value="">Escolha</option>
                  {assets.data.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` (@${p.instagram})` : ' (sem Instagram)'}</option>)}
                </Select>
              </div>
              <Button disabled={!page} onClick={() => void run(async () => { await api('/integrations/meta/page', 'PUT', { client_id: Number(client), page_id: page }); setPage('') })}>Vincular Página</Button>
            </div>
            <ul className="divide-y divide-line">
              {linked.map((a) => (
                <li key={a.id} className="py-2">
                  Conta de anúncios: <strong>{a.name}</strong> · lead = {data.lead_events[a.lead_event]}
                  <span className="block text-xs text-muted">{a.synced_at ? `Última tentativa: ${formatDateTime(a.synced_at, organization.timezone)}` : 'Ainda não sincronizada'}{a.sync_error && ` · ${a.sync_error}`}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-60 flex-1">
                <Select label="Conta de anúncios" value={account} onChange={(e) => setAccount(e.target.value)}>
                  <option value="">Escolha</option>
                  {assets.data.ad_accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.id}){a.currency && a.currency !== 'BRL' ? ` · ${a.currency}, não importa` : ''}</option>)}
                </Select>
              </div>
              <div className="min-w-60">
                <Select label="O que conta como lead" value={lead} onChange={(e) => setLead(e.target.value)}>
                  {Object.entries(data.lead_events).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </div>
              <Button disabled={!account} onClick={() => void run(async () => {
                await api('/integrations/meta/account', 'PUT', { client_id: Number(client), external_id: account, name: assets.data.ad_accounts.find((a) => a.id === account)?.name ?? account, lead_event: lead })
                setAccount('')
              })}>Vincular conta</Button>
            </div>
          </>
        )}
        {data.clients.length === 0 && <Empty>Cadastre um cliente primeiro.</Empty>}
      </div>
    </Card>
  )
}
