import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Field, Loading, Modal, PageHeader, useSubmit } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { formatDateTime, useSession } from '../lib/session'

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Meu perfil" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <NameCard />
        <PasswordCard />
        <TwoFactorCard />
        <SessionsCard />
      </div>
    </>
  )
}

function NameCard() {
  const { user } = useSession()
  const client = useQueryClient()
  const [name, setName] = useState(user.name)
  const [saved, setSaved] = useState(false)
  const form = useSubmit(async () => {
    setSaved(false)
    await api('/auth/user/profile-information', 'PUT', { name })
    await client.invalidateQueries({ queryKey: ['me'] })
    setSaved(true)
  })

  return (
    <Card title="Dados pessoais">
      <form onSubmit={form.submit} className="space-y-4">
        {saved && <Alert tone="success">Nome atualizado.</Alert>}
        <Alert>{form.message}</Alert>
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
        <Field label="E-mail" value={user.email} disabled readOnly />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Card>
  )
}

function PasswordCard() {
  const empty = { current_password: '', password: '', password_confirmation: '' }
  const [data, setData] = useState(empty)
  const [saved, setSaved] = useState(false)
  const client = useQueryClient()
  const form = useSubmit(async () => {
    setSaved(false)
    await api('/auth/user/password', 'PUT', data)
    setData(empty)
    setSaved(true)
    await client.invalidateQueries({ queryKey: ['sessions'] })
  })
  const input = (key: keyof typeof data, label: string, autoComplete: string) => (
    <Field label={label} type="password" value={data[key]} onChange={(e) => setData({ ...data, [key]: e.target.value })} error={form.field(key)} autoComplete={autoComplete} required />
  )

  return (
    <Card title="Senha" description="Ao trocar a senha, as outras sessões são encerradas.">
      <form onSubmit={form.submit} className="space-y-4">
        {saved && <Alert tone="success">Senha alterada.</Alert>}
        <Alert>{form.message}</Alert>
        {input('current_password', 'Senha atual', 'current-password')}
        {input('password', 'Nova senha (12+ caracteres, maiúscula, minúscula e número)', 'new-password')}
        {input('password_confirmation', 'Repita a nova senha', 'new-password')}
        <Button type="submit" disabled={form.busy}>Alterar senha</Button>
      </form>
    </Card>
  )
}

function TwoFactorCard() {
  const { user } = useSession()
  const client = useQueryClient()
  // Ação aguardando a confirmação de senha exigida pelo servidor.
  const [pending, setPending] = useState<(() => Promise<void>) | null>(null)
  const [setup, setSetup] = useState<{ svg: string; secret: string } | null>(null)
  const [codes, setCodes] = useState<string[]>([])
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  const protect = async (action: () => Promise<void>) => {
    setError('')
    try {
      await action()
    } catch (e) {
      if (e instanceof ApiError && e.status === 423) setPending(() => action)
      else setError(e instanceof Error ? e.message : 'Falha inesperada.')
    }
  }

  const enable = () => protect(async () => {
    await api('/auth/user/two-factor-authentication', 'POST')
    const [{ svg }, { secretKey }] = await Promise.all([
      api<{ svg: string }>('/auth/user/two-factor-qr-code'),
      api<{ secretKey: string }>('/auth/user/two-factor-secret-key'),
    ])
    setSetup({ svg, secret: secretKey })
  })
  const showCodes = () => protect(async () => setCodes(await api<string[]>('/auth/user/two-factor-recovery-codes')))
  const disable = () => protect(async () => {
    await api('/auth/user/two-factor-authentication', 'DELETE')
    setCodes([])
    await client.invalidateQueries({ queryKey: ['me'] })
  })
  const confirm = useSubmit(async () => {
    await api('/auth/user/confirmed-two-factor-authentication', 'POST', { code: code.replace(/\s/g, '') })
    setSetup(null)
    setCode('')
    await client.invalidateQueries({ queryKey: ['me'] })
    await showCodes()
  })

  return (
    <Card title="Verificação em duas etapas" description="Pede um código do celular além da senha.">
      <div className="space-y-4">
        <Badge tone={user.two_factor_enabled ? 'good' : 'warn'}>{user.two_factor_enabled ? 'Ativa' : 'Inativa'}</Badge>
        <Alert>{error}</Alert>
        {setup ? (
          <form onSubmit={confirm.submit} className="space-y-3">
            <p className="text-sm">Leia o QR Code no Google Authenticator, Microsoft Authenticator ou similar.</p>
            <img alt="QR Code para o aplicativo autenticador" className="rounded-lg bg-white p-3" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.svg)}`} />
            <p className="break-all text-xs text-muted">Ou digite a chave: <code>{setup.secret}</code></p>
            <Field label="Código de 6 dígitos" value={code} onChange={(e) => setCode(e.target.value)} error={confirm.error?.message} inputMode="numeric" autoComplete="one-time-code" required />
            <Button type="submit" disabled={confirm.busy}>Confirmar e ativar</Button>
          </form>
        ) : user.two_factor_enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={showCodes}>Ver códigos de recuperação</Button>
            <Button variant="danger" onClick={disable}>Desativar</Button>
          </div>
        ) : (
          <Button onClick={enable}>Ativar</Button>
        )}
        {codes.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">Códigos de recuperação</p>
            <p className="mb-2 text-xs text-muted">Guarde em um gerenciador de senhas. Cada código funciona uma vez.</p>
            <ul className="grid gap-1 rounded-lg bg-canvas p-3 font-mono text-xs sm:grid-cols-2">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}
      </div>
      {pending && <ConfirmPassword onClose={() => setPending(null)} onConfirmed={() => { const action = pending; setPending(null); void protect(action) }} />}
    </Card>
  )
}

function ConfirmPassword({ onClose, onConfirmed }: { onClose: () => void; onConfirmed: () => void }) {
  const [password, setPassword] = useState('')
  const form = useSubmit(async () => {
    await api('/auth/user/confirm-password', 'POST', { password })
    onConfirmed()
  })

  return (
    <Modal title="Confirme sua senha" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-4">
        <Alert>{form.message}</Alert>
        <Field label="Senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} error={form.field('password')} autoComplete="current-password" autoFocus required />
        <Button type="submit" disabled={form.busy}>Confirmar</Button>
      </form>
    </Modal>
  )
}

interface SessionInfo { id: string; ip_address: string | null; user_agent: string | null; last_activity: string; current: boolean }

function SessionsCard() {
  const { organization } = useSession()
  const client = useQueryClient()
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionInfo[]>('/profile/sessions') })
  const end = async (id?: string) => {
    await api(id ? `/profile/sessions/${id}` : '/profile/sessions', 'DELETE')
    await client.invalidateQueries({ queryKey: ['sessions'] })
  }

  return (
    <Card title="Sessões abertas">
      {sessions.isPending ? <Loading /> : (
        <>
          <ul className="divide-y divide-line text-sm">
            {sessions.data?.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate" title={s.user_agent ?? ''}>{s.user_agent ?? 'Dispositivo desconhecido'}</p>
                  <p className="text-xs text-muted">{s.ip_address} · {formatDateTime(s.last_activity, organization.timezone)}</p>
                </div>
                <span className="ml-auto">{s.current ? <Badge tone="good">esta sessão</Badge> : <Button variant="danger" onClick={() => end(s.id)}>Encerrar</Button>}</span>
              </li>
            ))}
          </ul>
          {(sessions.data?.length ?? 0) > 1 && <Button variant="secondary" className="mt-3" onClick={() => end()}>Encerrar todas as outras</Button>}
        </>
      )}
    </Card>
  )
}
