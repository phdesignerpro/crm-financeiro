import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { useSession } from '../lib/session'
import type { Range } from './CompareSelect'
import { Alert, Badge, Button, Card, Field, Loading, TextArea, useSubmit } from './ui'

const AREAS: Record<string, string> = {
  palavras_chave: 'Palavras-chave', anuncios_criativos: 'Anúncios e criativos', pagina_destino: 'Página de destino', publico_segmentacao: 'Público e segmentação',
  orcamento_lances: 'Orçamento e lances', rastreamento: 'Rastreamento de conversões', estrutura: 'Estrutura da conta',
}
const STATUS = { bom: ['good', 'Bom'], atencao: ['warn', 'Atenção'], problema: ['warn', 'Problema'], sem_dados: [undefined, 'Sem dados'] } as const
const PRIORITY = { alta: 'Prioridade alta', media: 'Prioridade média', baixa: 'Prioridade baixa' }

interface Result {
  resumo: string
  diagnostico: { area: string; situacao: keyof typeof STATUS; explicacao: string }[]
  acoes: { titulo: string; area: string; prioridade: keyof typeof PRIORITY; evidencia: string; como_fazer: string[]; por_que: string; acompanhar: string }[]
  negativar: { termo: string; motivo: string }[]
  textos_sugeridos: { tipo: string; texto: string; por_que: string }[]
  faltou: string[]
  glossario: { termo: string; significado: string }[]
}
interface Analysis { id: number; result: Result; model: string; user: string | null; created_at: string; from: string; to: string; unavailable?: string[] }

const problem = (e: unknown) => Object.values((e as { errors?: Record<string, string[]> }).errors ?? {})[0]?.[0] ?? (e instanceof Error ? e.message : 'Falha inesperada.')

/** `period` é o escolhido nas outras abas; vazio usa os últimos 30 dias. */
export default function CampaignCoach({ account, period, setPeriod }: { account: { id: number; name: string; external_id: string | null }; period: Range; setPeriod: (range: Range) => void }) {
  const { can } = useSession()
  const client = useQueryClient()
  const [fallback] = useState<Range>(() => ({ from: new Date(Date.now() - 29 * 86_400_000).toLocaleDateString('sv'), to: new Date().toLocaleDateString('sv') }))
  const range = { from: period.from || fallback.from, to: period.to || fallback.to }
  const [notes, setNotes] = useState('')
  const [page, setPage] = useState('')
  const [chosen, setChosen] = useState(0)
  const query = useQuery({ queryKey: ['ad-coach', account.id], queryFn: () => api<{ analyses: Analysis[] }>(`/traffic/accounts/${account.id}/coach`) })
  const run = useSubmit(async () => {
    const created = await api<Analysis>(`/traffic/accounts/${account.id}/coach`, 'POST', { ...range, notes: notes || null, page: page.trim() || null })
    setChosen(0)
    client.setQueryData(['ad-coach', account.id], { analyses: [created, ...(query.data?.analyses ?? [])] })
  })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{problem(query.error)}</Alert>
  const analyses = query.data.analyses
  const current = analyses[chosen]

  return (
    <div className="space-y-4">
      <Card title={`Gestor de tráfego IA · ${account.name}`} description="Analisa palavras-chave, anúncios, página de destino, público, orçamento e conversões, e explica o porquê de cada mudança. Só sugere: nada é alterado nas campanhas.">
        {!account.external_id ? <Alert tone="info">Vincule esta conta à plataforma nas Integrações para a análise ler os detalhes das campanhas.</Alert> : !can('ai.use') ? <Alert tone="info">Sua função não permite usar a IA.</Alert> : (
          <form onSubmit={run.submit} className="space-y-3">
            <div className="flex flex-wrap gap-3">
              <Field label="De" type="date" value={range.from} onChange={(e) => setPeriod({ to: range.to, from: e.target.value })} required />
              <Field label="Até" type="date" value={range.to} onChange={(e) => setPeriod({ from: range.from, to: e.target.value })} required />
              <div className="min-w-60 flex-1"><Field label="Página de destino (opcional)" type="url" value={page} onChange={(e) => setPage(e.target.value)} placeholder="https://… se quiser que ela seja analisada" /></div>
            </div>
            <TextArea label="Contexto e dúvidas (opcional)" value={notes} maxLength={1500} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: queremos causas trabalhistas em Goiânia; muitos contatos não têm perfil; por que o custo subiu?" />
            <Alert>{run.error && problem(run.error)}</Alert>
            <Button type="submit" disabled={run.busy}>{run.busy ? 'Analisando… pode levar alguns minutos' : 'Analisar campanhas'}</Button>
            <p className="text-xs text-muted">Envia ao provedor de IA os nomes das campanhas, palavras, termos pesquisados, anúncios, resultados e o texto da página. Conta como uma análise no limite mensal.</p>
          </form>
        )}
      </Card>

      {analyses.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {analyses.map((a, i) => <Button key={a.id} variant={i === chosen ? 'primary' : 'secondary'} onClick={() => setChosen(i)}>{date(a.created_at.slice(0, 10))} · {date(a.from)} a {date(a.to)}</Button>)}
        </div>
      )}
      {current && <Answer analysis={current} />}
    </div>
  )
}

function Answer({ analysis }: { analysis: Analysis }) {
  const r = analysis.result
  const [copied, setCopied] = useState(false)
  const copyNegatives = async () => {
    await navigator.clipboard.writeText(r.negativar.map((n) => n.termo).join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <Card title="Como está a conta" description={`Período de ${date(analysis.from)} a ${date(analysis.to)}${analysis.user ? ` · pedida por ${analysis.user}` : ''} · ${analysis.model}. Gerada por IA: confira antes de aplicar.`}>
        {analysis.unavailable && analysis.unavailable.length > 0 && <Alert tone="info">Parte dos dados não veio e ficou fora da análise: {analysis.unavailable.join(' | ')}</Alert>}
        <p className="whitespace-pre-line text-sm leading-relaxed">{r.resumo}</p>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {r.diagnostico.map((d, i) => (
          <div key={i} className="rounded-xl border border-line bg-surface p-3 text-sm">
            <p className="mb-1 flex items-center justify-between gap-2 font-semibold">{AREAS[d.area] ?? d.area} <Badge tone={STATUS[d.situacao]?.[0]}>{STATUS[d.situacao]?.[1] ?? d.situacao}</Badge></p>
            <p className="text-muted">{d.explicacao}</p>
          </div>
        ))}
      </div>

      <Card title="O que fazer" description="Da mais importante para a menos.">
        <ol className="space-y-4">
          {r.acoes.map((a, i) => (
            <li key={i} className="rounded-xl border border-line p-3 text-sm">
              <p className="font-semibold">{i + 1}. {a.titulo}</p>
              <p className="mb-2 text-xs text-muted">{AREAS[a.area] ?? a.area} · {PRIORITY[a.prioridade]}</p>
              <p><strong>O que os dados mostram:</strong> {a.evidencia}</p>
              <p className="mt-2 font-medium">Como fazer:</p>
              <ul className="list-disc pl-5">{a.como_fazer.map((step, n) => <li key={n}>{step}</li>)}</ul>
              <p className="mt-2 rounded-lg bg-canvas p-2"><strong>Para aprender:</strong> {a.por_que}</p>
              <p className="mt-2 text-muted"><strong>Acompanhe:</strong> {a.acompanhar}</p>
            </li>
          ))}
        </ol>
      </Card>

      {r.negativar.length > 0 && (
        <Card title="Termos para negativar" description="Confira um a um antes de adicionar no Google Ads.">
          <ul className="divide-y divide-line text-sm">{r.negativar.map((n, i) => <li key={i} className="py-2"><strong>{n.termo}</strong><span className="block text-muted">{n.motivo}</span></li>)}</ul>
          <Button variant="secondary" className="mt-3" onClick={copyNegatives}>{copied ? 'Copiado!' : 'Copiar lista'}</Button>
        </Card>
      )}

      {r.textos_sugeridos.length > 0 && (
        <Card title="Textos sugeridos para testar">
          <ul className="divide-y divide-line text-sm">{r.textos_sugeridos.map((t, i) => <li key={i} className="py-2"><span className="text-xs text-muted">{t.tipo} · {t.texto.length} caracteres</span><strong className="block">{t.texto}</strong><span className="text-muted">{t.por_que}</span></li>)}</ul>
        </Card>
      )}

      {(r.faltou.length > 0 || r.glossario.length > 0) && (
        <Card title="Para aprender e completar">
          {r.glossario.length > 0 && <dl className="space-y-2 text-sm">{r.glossario.map((g, i) => <div key={i}><dt className="font-semibold">{g.termo}</dt><dd className="text-muted">{g.significado}</dd></div>)}</dl>}
          {r.faltou.length > 0 && <><p className="mt-4 text-sm font-medium">Para a próxima análise ficar melhor:</p><ul className="list-disc pl-5 text-sm text-muted">{r.faltou.map((f, i) => <li key={i}>{f}</li>)}</ul></>}
        </Card>
      )}
    </>
  )
}
