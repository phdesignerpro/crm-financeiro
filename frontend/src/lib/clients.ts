export const STATUSES = { onboarding: 'Em implantação', active: 'Ativo', paused: 'Pausado', ended: 'Encerrado' } as const
export const STATUS_TONES = { onboarding: 'brand', active: 'good', paused: 'warn', ended: 'neutral' } as const
export const SERVICE_TYPES = { social_media: 'Social media', paid_traffic: 'Tráfego pago', web: 'Sites e landing pages', design: 'Design', consulting: 'Consultoria', other: 'Outros' } as const
export const BILLING = { monthly: 'Mensal', one_time: 'Avulso' } as const
export const SERVICE_STATUSES = { active: 'Ativo', paused: 'Pausado', ended: 'Encerrado' } as const
export const PLATFORMS = { instagram: 'Instagram', facebook: 'Facebook', meta_ads: 'Meta Ads', google_ads: 'Google Ads', google_analytics: 'Google Analytics', tiktok: 'TikTok', linkedin: 'LinkedIn', website: 'Site', other: 'Outra' } as const
export const ACTIVITY_TYPES = { note: 'Anotação', call: 'Ligação', meeting: 'Reunião', email: 'E-mail' } as const

export type Status = keyof typeof STATUSES

export interface Contact { id: number; name: string; role: string | null; email: string | null; phone: string | null; is_primary: boolean }
export interface Account { id: number; platform: keyof typeof PLATFORMS; name: string; identifier: string | null; url: string | null }
export interface Person { id: number; name: string }

export interface Client {
  id: number
  trade_name: string
  legal_name: string | null
  document: string | null
  segment: string | null
  status: Status
  start_date: string | null
  renewal_date: string | null
  notes: string | null
  responsibles: Person[]
  contacts: Contact[]
  accounts: Account[]
}

export type ClientRow = Pick<Client, 'id' | 'trade_name' | 'segment' | 'status' | 'start_date' | 'renewal_date'> & { services: string[]; monthly?: string }

export interface CatalogService { id: number; name: string; type: keyof typeof SERVICE_TYPES; is_active: boolean }

export interface Contracted {
  id: number
  service_id: number
  name: string
  type: keyof typeof SERVICE_TYPES
  billing: keyof typeof BILLING
  due_day: number | null
  status: keyof typeof SERVICE_STATUSES
  start_date: string
  end_date: string | null
  description: string | null
  amount?: string
}

export interface ClientDocument { id: number; title: string; category: 'contract' | 'document'; original_name: string; size: number; uploaded_by: string | null; created_at: string }
export interface Activity { id: number; type: string; body: string; user: string | null; occurred_at: string }

export interface Dashboard {
  period: { from: string; to: string }
  clients: { active: number; onboarding: number; paused: number; new_in_period: number }
  new_clients_by_month: { month: string; count: number }[]
  renewals: { id: number; name: string; date: string; overdue: boolean }[]
  activities: (Omit<Activity, 'type'> & { client_id: number; client: string })[]
  crm?: { open_leads: number; sent_proposals: number; follow_ups_due: number }
  projects?: {
    open_tasks: number; overdue: number; high_priority: number; active_count: number
    next: { id: number; project_id: number; title: string; context: string; due_date: string | null; priority: 'low' | 'normal' | 'high' | 'urgent' }[]
    active: { id: number; name: string; client: string | null; due_date: string | null; progress: number }[]; deliveries: { id: number; project_id: number; title: string; project: string; due_date: string }[] }
  finance?: { income: string; expense: string; profit: string; received: string; overdue: { count: number; amount: string } }
  social?: { awaiting: number; changes: number; next_week: number; late: number; month_total: number; month_published: number }
  finance_series?: { month: string; income: string; expense: string }[]
  traffic?: { spend: number; leads: number; cpl: number | null }
  sites?: { down: number; ssl: number; renewals: { id: number; site_id: number; label: string; client: string; due_date: string }[] }
  financial?: { reference_date: string; monthly_recurring: string; one_time_in_period: string; by_service_type: { type: keyof typeof SERVICE_TYPES; total: string }[] }
}
