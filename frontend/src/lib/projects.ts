export const PROJECT_STATUSES = { planning: 'Planejamento', active: 'Em andamento', paused: 'Pausado', done: 'Concluído', canceled: 'Cancelado' } as const
export const TASK_STATUSES = { todo: 'A fazer', doing: 'Em andamento', review: 'Em revisão', done: 'Concluída' } as const
export const PRIORITIES = { low: 'Baixa', normal: 'Normal', high: 'Alta', urgent: 'Urgente' } as const
export const RECURRENCES = { none: 'Não repete', daily: 'Diária', weekly: 'Semanal', monthly: 'Mensal' } as const

export type TaskStatus = keyof typeof TASK_STATUSES
export type Priority = keyof typeof PRIORITIES

export interface Project {
  id: number; name: string; status: keyof typeof PROJECT_STATUSES; client_id: number | null; client: string | null
  owner_id: number | null; owner: string | null; start_date: string | null; due_date: string | null
  tasks_count: number; done_count: number; progress: number
}
export interface ProjectDetail extends Project { description: string | null; time: { total: number; by_member: { name: string; minutes: number }[] } }
export interface Options { members: { id: number; name: string; me: boolean }[]; clients: { id: number; name: string }[] }
export interface TemplateTask { title: string; priority: Priority; offset_days: number | null; checklist: string[]; is_delivery: boolean }
export interface Template { id: number; name: string; tasks: TemplateTask[] }

export interface TaskCard {
  id: number; title: string; status: TaskStatus; priority: Priority; project_id: number; project: string; parent_id: number | null
  assignee_id: number | null; assignee: string | null; is_delivery: boolean; due_date: string | null; overdue: boolean; blocked: boolean
  subtasks: number; subtasks_done: number; checklist: number; checklist_done: number
}
export interface Task {
  id: number; title: string; description: string | null; status: TaskStatus; priority: Priority; project_id: number; project: string
  parent_id: number | null; assignee_id: number | null; is_delivery: boolean; recurrence: keyof typeof RECURRENCES; due_date: string | null
  checklist: { text: string; done: boolean }[]
  subtasks: { id: number; title: string; status: TaskStatus; assignee: string | null }[]
  depends_on: { id: number; title: string; status: TaskStatus }[]
  events: { id: number; type: 'system' | 'comment'; body: string; user: string | null; created_at: string }[]
  attachments: { id: number; original_name: string; size: number; uploaded_by: string | null }[]
  time: { total: number; entries: { id: number; work_date: string; minutes: number | null; note: string | null; user: string; mine: boolean; started_at: string | null }[] }
}
export interface Running { running: { task_id: number; project_id: number; title: string; started_at: string } | null }
export interface Notices { unread: number; items: { id: number; title: string; link: string; read: boolean; created_at: string }[] }

export const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}min`
