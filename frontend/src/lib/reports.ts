export interface Metrics { spend: number; impressions: number; clicks: number; leads: number; sales: number; revenue: number; ctr: number | null; cpc: number | null; cpl: number | null; cpa: number | null; roas: number | null }
export interface ReportData {
  compare?: { from: string; to: string }
  traffic: { totals: Metrics; previous: Metrics; campaigns: (Metrics & { name: string; platform: 'meta' | 'google'; previous?: Metrics | null })[] } | null
  social: { published: { title: string; date: string; platforms: string[]; url: string | null }[]; counts: { planned: number; published: number; waiting: number } }
  deliveries: { title: string; date: string }[]
  maintenance: { site: string; count: number }[]
  internal?: {
    tasks_done: number; minutes: number; income?: number; expense?: number
    optimizations: { date: string; body: string }[]; maintenance: { site: string; date: string; body: string }[]
  }
}
