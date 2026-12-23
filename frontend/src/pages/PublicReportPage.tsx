import { useQuery } from '@tanstack/react-query'
import ReportBody from '../components/ReportBody'
import { Alert, Card, Loading } from '../components/ui'
import { api } from '../lib/api'
import { date } from '../lib/format'
import type { ReportData } from '../lib/reports'

interface Data { agency: string; color: string; client: string; period_from: string; period_to: string; summary: string | null; data: ReportData; pdf_url: string }

export default function PublicReportPage() {
  const token = window.location.hash.slice(1)
  const query = useQuery({ queryKey: ['public-report', token], queryFn: () => api<Data>('/report-link/lookup', 'POST', { token }), retry: false, enabled: !!token })

  if (!token || query.isError) return <main className="mx-auto max-w-md p-8"><Alert>{query.error?.message ?? 'Link inválido. Peça um novo à agência.'}</Alert></main>
  if (query.isPending) return <Loading />
  const report = query.data

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <header className="border-b-4 pb-3" style={{ borderColor: report.color }}>
        <p className="text-sm text-muted">{report.agency}</p>
        <h1 className="text-2xl font-semibold">Relatório · {report.client}</h1>
        <p className="text-sm text-muted">{date(report.period_from)} a {date(report.period_to)}</p>
        <a href={report.pdf_url} className="mt-2 inline-block text-sm text-brand-ink underline">Baixar em PDF</a>
      </header>
      {report.summary && <Card title="Conclusões e próximos passos"><p className="whitespace-pre-wrap text-sm">{report.summary}</p></Card>}
      <ReportBody data={report.data} />
    </main>
  )
}
