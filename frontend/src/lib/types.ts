export interface Organization {
  id: number
  name: string
  primary_color: string
  timezone: string
  logo_url: string | null
}

export interface Me {
  user: { id: number; name: string; email: string; two_factor_enabled: boolean }
  organization: Organization
  role: { key: string; name: string }
  permissions: string[]
  organizations: { id: number; name: string }[]
}

export interface Member {
  id: number
  name: string
  email: string
  role: { id: number; key: string; name: string }
  is_active: boolean
  granted: string[]
  revoked: string[]
  two_factor_enabled: boolean
  last_login_at: string | null
}

export interface Role {
  id: number
  name: string
  is_system: boolean
  is_owner: boolean
  permissions: string[]
  members_count: number
}

export interface Permission {
  key: string
  group: string
  label: string
}

export interface Paginated<T> {
  data: T[]
  current_page: number
  last_page: number
  total: number
}

export interface AuditEntry {
  id: number
  action: string
  user: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  created_at: string
}
