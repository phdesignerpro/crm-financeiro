import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { money, parseAmount } from '../lib/format'
import { formatDateTime, useSession } from '../lib/session'

interface Settings { provider: string; model: string; key_hint: string; monthly_limit: number; price_input: number | null; price_output: number | null }
interface Data {
  providers: Record<string, string>; settings: Settings | null; used: number
  history: { id: number; report_id: number | null; model: string; status: string; error: string | null; user: string | null; input_tokens: number; output_tokens: number; cost: number | null; created_at: string }[]
}

export default function IntelligencePage() {
  const query = useQuery({ queryKey: ['ai'], queryFn: () => api<Data>('/ai/settings') })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  return <Content key={query.data.settings?.key_hint ?? 'novo'} data={query.data} />
}

function Content({ data }: { data: Data }) {
  const { organization } = useSession()
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['ai'] })
  const current = data.settings
  const [form, setForm] = useState({
    provider: current?.provider ?? 'anthropic', api_key: '', model: current?.model ?? '', monthly_limit: String(current?.monthly_limit ?? 30),
    price_input: current?.price_input?.toString().replace('.', ',') ?? '', price_output: current?.price_output?.toString().replace('.', ',') ?? '',
  })
  const [models, setModels] = useState<string[]>(current ? [current.model] : [])
  const [saved, setSaved] = useState(false)
  const sameProvider = current?.provider === form.provider
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => { setForm({ ...form, [key]: e.target.value }); setSaved(false) } })

  const load = useSubmit(async () => {
    const { models: list } = await api<{ models: string[] }>('/ai/models', 'POST', { provider: form.provider, api_key: form.api_key || null })
    setModels(list)
    setForm((f) => ({ ...f, model: list.includes(f.model) ? f.model : list.includes('claude-opus-5-6') ? 'claude-opus-5-6' : '' }))
  })
  const save = useSubmit(async () => {
    await api('/ai/settings', 'PUT', {
      ...form, api_key: form.api_key || null,
      price_input: form.price_input ? parseAmount(form.price_input) ?? form.price_input : null,
      price_output: form.price_output ? parseAmount(form.price_output) ?? form.price_output : null,
    })
    setSaved(true)
    setForm((f) => ({ ...f, api_key: '' }))
    await refresh()
  })
  const month = new Date().toISOString().slice(0, 7)
  const spent = data.history.filter((h) => h.created_at.startsWith(month)).reduce((sum, h) => sum + (h.cost ?? 0), 0)
  const error = save.error ?? load.error

  return (
    <>
      <PageHeader title="PH Growth Intelligence" description="Provedor, chave e limite de uso da inteligência artificial." />
      <Alert tone="info">
        Ao pedir uma análise, os números do período, os nomes de campanhas, os títulos publicados e as anotações de otimização são enviados ao provedor escolhido.
        Nome do cliente, contatos e valores financeiros da agência não são incluídos. O uso é cobrado pelo provedor.
      </Alert>

      <Card title="Configuração" className="mt-4">
        <form onSubmit={save.submit} className="space-y-3">
          <Alert>{error && (Object.values(error.errors)[0]?.[0] ?? error.message)}</Alert>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Provedor" value={form.provider} onChange={(e) => { setForm({ ...form, provider: e.target.value, model: '', api_key: '' }); setModels([]) }}>
              {Object.entries(data.providers).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <Field label="Chave de API" type="password" autoComplete="off" {...bind('api_key')} placeholder={sameProvider ? `Salva (termina em ${current.key_hint}). Preencha só para trocar.` : 'Cole a chave'} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button type="button" variant="secondary" disabled={load.busy || (!form.api_key && !sameProvider)} onClick={() => void load.submit()}>{load.busy ? 'Consultando…' : 'Testar chave e listar modelos'}</Button>
            <div className="min-w-64 flex-1"><Select label="Modelo" {...bind('model')} required><option value="">Liste os modelos e escolha</option>{models.map((m) => <option key={m} value={m}>{m}</option>)}</Select></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Máximo de análises por mês" type="number" min={1} max={1000} {...bind('monthly_limit')} required />
            <Field label="Preço de entrada (R$ por 1 milhão de tokens)" inputMode="decimal" {...bind('price_input')} />
            <Field label="Preço de saída (R$ por 1 milhão de tokens)" inputMode="decimal" {...bind('price_output')} />
          </div>
          <p className="text-xs text-muted">Os preços são opcionais e servem só para estimar o gasto. Consulte a tabela do provedor e converta para reais.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={save.busy}>Salvar</Button>
            {current && <Button type="button" variant="danger" onClick={() => window.confirm('Remover a chave e desativar a IA?') && void api('/ai/settings', 'DELETE').then(refresh)}>Remover chave</Button>}
            {saved && <span className="text-sm text-muted">Salvo.</span>}
          </div>
        </form>
      </Card>

      <Card title="Uso" description={`${data.used}${current ? ` de ${current.monthly_limit}` : ''} análises neste mês · gasto estimado ${money(spent)}`} className="mt-4">
        {data.history.length === 0 ? <Empty>Nenhuma análise ainda. Gere um relatório e peça a análise nele.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className="text-muted">{formatDateTime(h.created_at, organization.timezone)}</span>
                <span>{h.model} · {h.user ?? '—'}</span>
                <span className="text-muted">{(h.input_tokens + h.output_tokens).toLocaleString('pt-BR')} tokens{h.cost !== null && ` · ${money(h.cost)}`}</span>
                {h.status !== 'done' && <span className="text-red-600 dark:text-red-400">{h.error}</span>}
                {h.report_id && <Link to={`/relatorios?report=${h.report_id}`} className="underline">relatório</Link>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
