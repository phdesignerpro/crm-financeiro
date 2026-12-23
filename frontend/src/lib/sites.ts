export const TYPES = { site: 'Site', landing: 'Landing page', store: 'Loja virtual', other: 'Outro' } as const
export const KINDS = { domain: 'Domínio', hosting: 'Hospedagem', ssl: 'Certificado SSL', license: 'Licença', other: 'Outro serviço' } as const

export interface Renewal { id: number; site_id: number; kind: keyof typeof KINDS; description: string | null; due_date: string; period_months: number | null }

export const daysUntil = (value: string) => Math.round((Date.parse(value) - Date.parse(new Date().toLocaleDateString('sv'))) / 86_400_000)
