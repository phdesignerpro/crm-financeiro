import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { formatDateTime, useSession } from '../lib/session'
import { Alert, Button, Card, Field, Loading, Select, useSubmit } from './ui'

interface Google {
  settings: { client_id: string; connected: boolean; sync_every: number } | null
  redirect_uri: string
  lead_events: Record<string, string>
  accounts: { id: number; client_id: number; name: string; external_id: string; lead_event: string; synced_at: string | null; sync_error: string | null }[]
}
interface Found { id: string; name: string; currency: string | null }

const RETURNS: Record<string, { tone: 'info' | 'error'; text: string }> = {
  ok: { tone: 'info', text: 'Google Ads conectado. Agora vincule as contas aos clientes.' },
  cancelado: { tone: 'error', text: 'A autorização foi cancelada no Google.' },
  expirado: { tone: 'error', text: 'O pedido de conexão expirou. Clique em "Conectar com o Google" de novo.' },
  erro: { tone: 'error', text: 'O Google recusou a conexão. Confira o client ID, a chave secreta e o endereço de redirecionamento.' },
}

const problem = (e: unknown) => Object.values((e as { errors?: Record<string, string[]> }).errors ?? {})[0]?.[0] ?? (e instanceof Error ? e.message : 'Falha inesperada.')

export default function GoogleIntegration({ clients }: { clients: { id: number; name: string }[] }) {
  const query = useQuery({ queryKey: ['google-integration'], queryFn: () => api<Google>('/integrations/google') })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  return (
    <>
      <Connection data={query.data} />
      {query.data.settings?.connected && <Accounts data={query.data} clients={clients} />}
    </>
  )
}

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['google-integration', 'google-accounts', 'ad-accounts'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}

function Connection({ data }: { data: Google }) {
  const refresh = useRefresh()
  const [clientId, setClientId] = useState(data.settings?.client_id ?? '')
  const [secret, setSecret] = useState('')
  const [every, setEvery] = useState(String(data.settings?.sync_every ?? 24))
  const [returned] = useState(() => RETURNS[new URLSearchParams(window.location.search).get('google') ?? ''])
  const connected = data.settings?.connected
  // Salva o que está no formulário e leva para a tela de autorização do Google.
  const connect = useSubmit(async () => {
    await api('/integrations/google', 'PUT', { client_id: clientId.trim(), client_secret: secret.trim() || null, sync_every: Number(every) })
    setSecret('')
    const { url } = await api<{ url: string }>('/integrations/google/authorize', 'POST')
    window.location.assign(url)
  })
  const save = useSubmit(async () => {
    await api('/integrations/google', 'PUT', { client_id: clientId.trim(), client_secret: secret.trim() || null, sync_every: Number(every) })
    setSecret('')
    await refresh()
  })
  const error = connect.error ?? save.error

  return (
    <Card title="Conexão com o Google Ads" description={connected ? 'Conectado.' : 'Ainda não conectado.'} className="mt-4">
      <form onSubmit={connect.submit} className="space-y-3">
        {returned && <Alert tone={returned.tone === 'info' ? 'info' : undefined}>{returned.text}</Alert>}
        <Alert>{error && (Object.values(error.errors)[0]?.[0] ?? error.message)}</Alert>
        <Field label="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} required placeholder="...apps.googleusercontent.com" />
        <Field label="Chave secreta do cliente" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} required={!data.settings} placeholder={data.settings ? 'Preencha só para trocar' : ''} />
        <Select label="Atualizar os anúncios automaticamente" value={every} onChange={(e) => setEvery(e.target.value)}>
          <option value="6">A cada 6 horas</option><option value="12">A cada 12 horas</option><option value="24">Uma vez por dia</option><option value="0">Só quando eu pedir</option>
        </Select>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={connect.busy}>{connect.busy ? 'Abrindo o Google…' : connected ? 'Conectar de novo' : 'Conectar com o Google'}</Button>
          {connected && <Button type="button" variant="secondary" disabled={save.busy} onClick={() => save.submit()}>Salvar</Button>}
          {data.settings && <Button type="button" variant="danger" onClick={() => window.confirm('Desconectar o Google Ads?') && void api('/integrations/google', 'DELETE').then(refresh)}>Desconectar</Button>}
        </div>
      </form>
      <details className="mt-4 text-sm text-muted">
        <summary className="cursor-pointer">Como criar o client ID</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Em console.cloud.google.com, crie um projeto da agência.</li>
          <li>Em "APIs e serviços", ative a "Google Ads API".</li>
          <li>Configure a tela de consentimento (Google Auth Platform) e publique o app ("Em produção"). Em "Teste", a conexão cai em 7 dias.</li>
          <li>Crie um cliente OAuth do tipo "Aplicativo da Web" com este URI de redirecionamento autorizado: <code className="break-all">{data.redirect_uri}</code></li>
          <li>Na página da Google Ads API do projeto, peça o nível de acesso Explorer ou Basic: sem isso só funcionam contas de teste.</li>
        </ol>
        <p className="mt-2">Os nomes dos menus podem mudar.</p>
      </details>
    </Card>
  )
}

function Accounts({ data, clients }: { data: Google; clients: { id: number; name: string }[] }) {
  const { organization } = useSession()
  const refresh = useRefresh()
  const [client, setClient] = useState('')
  const [account, setAccount] = useState('')
  const [lead, setLead] = useState('all')
  const found = useQuery({ queryKey: ['google-accounts'], queryFn: () => api<{ accounts: Found[] }>('/integrations/google/accounts'), retry: false, staleTime: 60_000 })
  const link = useSubmit(async () => {
    await api('/integrations/google/account', 'PUT', { client_id: Number(client), external_id: account, lead_event: lead })
    setAccount('')
    await refresh()
  })
  const linked = data.accounts.filter((a) => String(a.client_id) === client)

  return (
    <Card title="Vincular contas do Google Ads" description="Escolha o cliente e a conta de anúncios dele." className="mt-4">
      <div className="space-y-4 text-sm">
        <Alert>{(link.error && problem(link.error)) || (found.isError ? problem(found.error) : '')}</Alert>
        <Select label="Cliente da conta do Google" value={client} onChange={(e) => { setClient(e.target.value); setAccount('') }}>
          <option value="">Escolha</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        {found.isPending && <Loading />}
        {client && found.data && (
          <>
            <ul className="divide-y divide-line">
              {linked.map((a) => (
                <li key={a.id} className="py-2">
                  <strong>{a.name}</strong> · lead = {data.lead_events[a.lead_event]}
                  <span className="block text-xs text-muted">{a.synced_at ? `Última tentativa: ${formatDateTime(a.synced_at, organization.timezone)}` : 'Ainda não sincronizada'}{a.sync_error && ` · ${a.sync_error}`}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-60 flex-1">
                <Select label="Conta do Google Ads" value={account} onChange={(e) => setAccount(e.target.value)}>
                  <option value="">Escolha</option>
                  {found.data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.id}){a.currency && a.currency !== 'BRL' ? ` · ${a.currency}, não importa` : ''}</option>)}
                </Select>
              </div>
              <div className="min-w-60">
                <Select label="O que conta como lead no Google" value={lead} onChange={(e) => setLead(e.target.value)}>
                  {Object.entries(data.lead_events).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </div>
              <Button disabled={!account || link.busy} onClick={() => link.submit()}>Vincular conta</Button>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}
