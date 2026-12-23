import { BILLING } from './clients'

export const SOURCES = { referral: 'Indicação', instagram: 'Instagram', facebook: 'Facebook', google: 'Google', website: 'Site', whatsapp: 'WhatsApp', prospecting: 'Prospecção', event: 'Evento', other: 'Outra' } as const
export const PROPOSAL_STATUSES = { draft: 'Rascunho', sent: 'Enviada', accepted: 'Aceita', rejected: 'Recusada' } as const

export interface Stage { id: number; name: string; kind: 'open' | 'won' | 'lost'; probability: number; position: number }
export interface LeadCard {
  id: number; name: string; contact_name: string | null; estimated_value: string; billing: keyof typeof BILLING; stage_id: number
  client_id: number | null; service: string | null; owner: string | null; next_follow_up: string | null; follow_up_note: string | null; overdue: boolean
}
export interface Board { stages: (Pick<Stage, 'id' | 'name' | 'kind'> & { count: number; value: string; leads: LeadCard[] })[]; follow_ups: LeadCard[] }

export interface ProposalItem { description: string; quantity: number; unit_price: string; billing: keyof typeof BILLING }
export interface Proposal {
  id: number; code: string; title: string; status: keyof typeof PROPOSAL_STATUSES; valid_until: string | null
  introduction: string | null; terms: string | null; items: ProposalItem[]; total_monthly: string; total_one_time: string
}

export interface Lead {
  id: number; name: string; contact_name: string | null; email: string | null; phone: string | null
  source: keyof typeof SOURCES; service_id: number | null; service: string | null; estimated_value: string; billing: keyof typeof BILLING
  owner_id: number | null; owner: string | null; next_follow_up: string | null; follow_up_note: string | null; notes: string | null
  lost_reason: string | null; stage_id: number; stage_kind: Stage['kind']; client_id: number | null
  activities: { id: number; type: string; body: string; user: string | null; occurred_at: string }[]
  proposals: Proposal[]
}

export interface Report {
  period: { from: string; to: string }
  created: number; won: number; lost: number; conversion_rate: number | null
  won_value: { monthly: string; one_time: string }
  open: { count: number; monthly: string; one_time: string }
  forecast: { monthly: string; one_time: string }
  by_source: { source: keyof typeof SOURCES; total: number; won: number }[]
  loss_reasons: { reason: string; total: number }[]
}
