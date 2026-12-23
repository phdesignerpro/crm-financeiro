import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Moon, Sun } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, Button, Field, Loading, useSubmit } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useResetSession } from '../lib/session'
import { useTheme } from '../lib/theme'

function AuthShell({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const { dark, toggle } = useTheme()
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-graphite p-12 text-white lg:flex">
        <p className="flex items-center gap-3 font-semibold"><span className="grid h-10 w-10 place-items-center rounded-lg bg-brand text-sm font-bold">PH</span>PH Growth Studio</p>
        <p className="max-w-md text-3xl font-semibold leading-snug">A operação da sua agência em um só lugar.</p>
        <p className="text-sm text-zinc-400">PH Growth</p>
      </div>
      <div className="relative flex items-center justify-center p-6">
        <button type="button" onClick={toggle} className="absolute right-4 top-4 rounded-lg p-2 text-muted hover:bg-surface" aria-label={dark ? 'Usar modo claro' : 'Usar modo escuro'}>
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <div className="w-full max-w-sm">
          <span className="mb-6 grid h-10 w-10 place-items-center rounded-lg bg-brand text-sm font-bold text-white lg:hidden">PH</span>
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          <div className="mt-6 space-y-4">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const reset = useResetSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [step, setStep] = useState<'password' | 'code'>('password')
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)

  const login = useSubmit(async () => {
    const result = await api<{ two_factor: boolean } | undefined>('/auth/login', 'POST', { email, password })
    if (result?.two_factor) setStep('code')
    else await reset()
  })
  const challenge = useSubmit(async () => {
    await api('/auth/two-factor-challenge', 'POST', recovery ? { recovery_code: code.trim() } : { code: code.replace(/\s/g, '') })
    await reset()
  })

  if (step === 'code') {
    return (
      <AuthShell title="Verificação em duas etapas" description={recovery ? 'Informe um dos seus códigos de recuperação.' : 'Informe o código do aplicativo autenticador.'}>
        <form onSubmit={challenge.submit} className="space-y-4">
          <Alert>{challenge.message ?? challenge.error?.message}</Alert>
          <Field label={recovery ? 'Código de recuperação' : 'Código de 6 dígitos'} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'} autoFocus required />
          <Button type="submit" className="w-full" disabled={challenge.busy}>Verificar</Button>
        </form>
        <button type="button" className="text-sm text-brand-ink underline" onClick={() => { setRecovery(!recovery); setCode('') }}>
          {recovery ? 'Usar o aplicativo autenticador' : 'Usar um código de recuperação'}
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Entrar" description="Acesse com o e-mail e a senha da sua conta.">
      <form onSubmit={login.submit} className="space-y-4">
        <Alert>{login.message}</Alert>
        <Field label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={login.field('email')} autoComplete="username" required autoFocus />
        <Field label="Senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} error={login.field('password')} autoComplete="current-password" required />
        <Button type="submit" className="w-full" disabled={login.busy}>{login.busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
      <Link to="/esqueci-senha" className="block text-sm text-brand-ink underline">Esqueci minha senha</Link>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState('')
  const form = useSubmit(async () => {
    setSent((await api<{ message: string }>('/auth/forgot-password', 'POST', { email })).message)
  })

  return (
    <AuthShell title="Recuperar senha" description="Enviaremos um link para você criar uma nova senha.">
      <form onSubmit={form.submit} className="space-y-4">
        <Alert tone="success">{sent}</Alert>
        <Alert>{form.message}</Alert>
        <Field label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={form.field('email')} autoComplete="username" required autoFocus />
        <Button type="submit" className="w-full" disabled={form.busy}>Enviar link</Button>
      </form>
      <Link to="/entrar" className="block text-sm text-brand-ink underline">Voltar para o login</Link>
    </AuthShell>
  )
}

const PASSWORD_HINT = 'Mínimo de 12 caracteres, com maiúscula, minúscula e número.'
const useFragment = () => new URLSearchParams(useLocation().hash.slice(1))

export function ResetPasswordPage() {
  const params = useFragment()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [done, setDone] = useState(false)
  const form = useSubmit(async () => {
    await api('/auth/reset-password', 'POST', { token: params.get('token'), email: params.get('email'), password, password_confirmation: confirmation })
    setDone(true)
  })

  if (done) {
    return (
      <AuthShell title="Senha redefinida">
        <Alert tone="success">Sua senha foi alterada e as sessões abertas foram encerradas.</Alert>
        <Button className="w-full" onClick={() => navigate('/entrar')}>Ir para o login</Button>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Criar nova senha" description={params.get('email') ?? undefined}>
      <form onSubmit={form.submit} className="space-y-4">
        <Alert>{form.message ?? form.field('email')}</Alert>
        <Field label="Nova senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} error={form.field('password')} hint={PASSWORD_HINT} autoComplete="new-password" required />
        <Field label="Repita a senha" type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="new-password" required />
        <Button type="submit" className="w-full" disabled={form.busy}>Salvar senha</Button>
      </form>
    </AuthShell>
  )
}

interface InvitationInfo { email: string; organization: string; has_account: boolean; authenticated_as: string | null }

export function InvitationPage() {
  const token = useFragment().get('token') ?? ''
  const navigate = useNavigate()
  const reset = useResetSession()
  const client = useQueryClient()
  const [data, setData] = useState({ name: '', password: '', password_confirmation: '' })
  const [accepted, setAccepted] = useState(false)
  // Depois do aceite o convite deixa de existir: a consulta não pode ser repetida.
  const info = useQuery({ queryKey: ['invitation', token], queryFn: () => api<InvitationInfo>('/invitations/lookup', 'POST', { token }), retry: false, enabled: !accepted })

  const accept = useSubmit(async () => {
    await api('/invitations/accept', 'POST', { token, ...(info.data?.has_account ? {} : data) })
    setAccepted(true)
    client.removeQueries({ queryKey: ['invitation'] })
    navigate('/')
    await reset()
  })

  if (info.isPending) return <Loading />
  if (info.isError) {
    return (
      <AuthShell title="Convite indisponível">
        <Alert>{info.error instanceof ApiError ? info.error.message : 'Não foi possível verificar o convite.'}</Alert>
        <Link to="/entrar" className="block text-sm text-brand-ink underline">Ir para o login</Link>
      </AuthShell>
    )
  }

  const { email, organization, has_account, authenticated_as } = info.data
  const mustLogin = has_account && authenticated_as !== email

  return (
    <AuthShell title={`Convite para ${organization}`} description={email}>
      {mustLogin ? (
        <>
          <Alert tone="info">Você já tem uma conta. Entre com {email} e abra o link do convite novamente.</Alert>
          <Button className="w-full" onClick={() => navigate('/entrar')}>Ir para o login</Button>
        </>
      ) : (
        <form onSubmit={accept.submit} className="space-y-4">
          <Alert>{accept.message}</Alert>
          {!has_account && (
            <>
              <Field label="Seu nome" value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} error={accept.field('name')} autoComplete="name" required />
              <Field label="Crie uma senha" type="password" value={data.password} onChange={(e) => setData({ ...data, password: e.target.value })} error={accept.field('password')} hint={PASSWORD_HINT} autoComplete="new-password" required />
              <Field label="Repita a senha" type="password" value={data.password_confirmation} onChange={(e) => setData({ ...data, password_confirmation: e.target.value })} autoComplete="new-password" required />
            </>
          )}
          <Button type="submit" className="w-full" disabled={accept.busy}>Aceitar convite</Button>
        </form>
      )}
    </AuthShell>
  )
}
