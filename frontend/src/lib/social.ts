export const SOCIAL_STATUSES = { draft: 'Rascunho', review: 'Revisão interna', client: 'Com o cliente', changes: 'Ajustes pedidos', approved: 'Aprovado', scheduled: 'Agendado', published: 'Publicado' } as const
export const NETWORKS = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', youtube: 'YouTube' } as const
export const FORMATS = { feed: 'Imagem', carousel: 'Carrossel', reel: 'Reels/vídeo curto', story: 'Stories', video: 'Vídeo' } as const
export const ACCEPT = '.png,.jpg,.jpeg,.webp,.mp4,.pdf'

export type SocialStatus = keyof typeof SOCIAL_STATUSES
export const statusTone = (s: SocialStatus) => (s === 'approved' || s === 'published' ? 'good' : s === 'changes' ? 'warn' : s === 'client' || s === 'scheduled' ? 'brand' : 'neutral')

export interface Asset { id: number; name: string; mime: string; size: number; url: string }
export interface PostCard {
  id: number; title: string; status: SocialStatus; format: keyof typeof FORMATS; platforms: (keyof typeof NETWORKS)[]
  client_id: number; client: string; assignee: string | null; scheduled_at: string | null; late: boolean; cover: string | null
}
export interface Post extends PostCard {
  caption: string | null; media_url: string | null; published_url: string | null; assignee_id: number | null; approved_by: string | null; approved_at: string | null
  auto_publish: boolean; auto_problem: string | null
  publications: { platform: keyof typeof NETWORKS; status: 'pending' | 'processing' | 'publishing' | 'done' | 'failed'; error: string | null; permalink: string | null }[]
  assets: Asset[]; events: { id: number; type: 'system' | 'comment' | 'client'; body: string; author: string | null; created_at: string }[]
}
export interface SocialOptions { clients: { id: number; name: string }[]; members: { id: number; name: string }[] }

/** "2027-03-10T09:30" (já no fuso da agência) → "10/03/2027 09:30". */
export const when = (value: string | null) => (value ? `${value.slice(0, 10).split('-').reverse().join('/')} ${value.slice(11)}` : 'Sem data')
