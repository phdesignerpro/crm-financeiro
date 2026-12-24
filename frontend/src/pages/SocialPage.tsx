import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import Media from '../components/Media'
import Tabs from '../components/Tabs'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { ACCEPT, FORMATS, NETWORKS, SOCIAL_STATUSES, statusTone, when, type Asset, type Post, type PostCard, type SocialOptions, type SocialStatus } from '../lib/social'
import { formatDateTime, useSession } from '../lib/session'

const TABS = ['Calendário', 'Conteúdos', 'Biblioteca'] as const
const PUBLICATION = { pending: 'aguardando o horário', processing: 'a Meta está processando', publishing: 'publicando', done: 'publicado', failed: 'falhou' }

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['posts', 'post', 'assets', 'links', 'notices', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}
const useOptions = () => useQuery({ queryKey: ['social-options'], queryFn: () => api<SocialOptions>('/social/options') })
const problem = (e: unknown) => Object.values((e as { errors?: Record<string, string[]> }).errors ?? {})[0]?.[0] ?? (e instanceof Error ? e.message : 'Falha inesperada.')

export default function SocialPage() {
  const { can } = useSession()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Calendário')
  const [client, setClient] = useState('')
  const [creating, setCreating] = useState(false)
  const [sharing, setSharing] = useState(false)
  const options = useOptions()
  const manage = can('social.manage')
  const open = Number(params.get('post')) || null

  const show = (id: number | null) => setParams(id ? { post: String(id) } : {}, { replace: !id })

  return (
    <>
      <PageHeader title="Social media" description="Planejamento, aprovação e publicação dos conteúdos." action={manage && <Button onClick={() => setCreating(true)}>Novo conteúdo</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-56">
          <Select label="Cliente" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Todos os clientes</option>
            {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        {client && <Button variant="secondary" onClick={() => setSharing(true)}>Link de aprovação</Button>}
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'Calendário' && <Calendar client={client} show={show} />}
      {tab === 'Conteúdos' && <List client={client} show={show} />}
      {tab === 'Biblioteca' && (client ? <Library client={Number(client)} /> : <Empty>Escolha um cliente para ver a biblioteca.</Empty>)}

      {creating && <PostForm client={client} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); show(id) }} />}
      {open && <PostModal key={open} id={open} onClose={() => show(null)} />}
      {sharing && <ShareModal client={Number(client)} onClose={() => setSharing(false)} />}
    </>
  )
}

type ViewProps = { client: string; show: (id: number) => void }

function usePosts(filters: Record<string, string>) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  return useQuery({ queryKey: ['posts', params], queryFn: () => api<{ total: number; posts: PostCard[] }>(`/social/posts?${params}`), placeholderData: keepPreviousData })
}

function Calendar({ client, show }: ViewProps) {
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('sv').slice(0, 7))
  const query = usePosts({ client_id: client, month })
  const [year, number] = month.split('-').map(Number)
  const offset = new Date(year, number - 1, 1).getDay()
  const days = new Date(year, number, 0).getDate()
  const shift = (step: number) => setMonth(new Date(year, number - 1 + step, 15).toLocaleDateString('sv').slice(0, 7))
  const title = new Date(year, number - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

  const planned = (query.data?.posts ?? []).filter((p) => p.scheduled_at)

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
      <div className="mb-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Mês anterior" onClick={() => shift(-1)} className="rounded-lg p-1.5 hover:bg-canvas"><ChevronLeft size={18} /></button>
        <h2 className="w-44 text-center text-sm font-semibold first-letter:uppercase">{title}</h2>
        <button type="button" aria-label="Próximo mês" onClick={() => shift(1)} className="rounded-lg p-1.5 hover:bg-canvas"><ChevronRight size={18} /></button>
      </div>
      <Alert>{query.error?.message}</Alert>
      <div className="hidden grid-cols-7 text-center text-xs text-muted sm:grid">{['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      {/* No celular aparecem só os dias com conteúdo. */}
      <ol className="grid gap-px sm:grid-cols-7">
        {Array.from({ length: offset }, (_, i) => <li key={`v${i}`} className="hidden sm:block" />)}
        {Array.from({ length: days }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`
          const posts = query.data?.posts.filter((p) => p.scheduled_at?.startsWith(day)) ?? []
          return (
            <li key={day} className={`min-w-0 border border-line p-1 sm:min-h-28 ${posts.length ? '' : 'hidden sm:block'}`}>
              <span className="text-xs text-muted">{i + 1}</span>
              {posts.map((p) => (
                <button key={p.id} type="button" onClick={() => show(p.id)} title={`${p.client}: ${p.title} (${SOCIAL_STATUSES[p.status]})`}
                  className={`mt-1 block w-full truncate rounded px-1.5 py-0.5 text-left text-xs ${p.late ? 'bg-red-500/15' : p.status === 'approved' || p.status === 'published' ? 'bg-emerald-500/15' : p.status === 'changes' ? 'bg-amber-500/20' : 'bg-brand-soft text-brand-ink'}`}>
                  {p.scheduled_at!.slice(11)} {p.title}
                </button>
              ))}
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-xs text-muted">Verde: aprovado ou publicado · Amarelo: ajustes pedidos · Vermelho: data passou sem publicar. Conteúdos sem data aparecem em "Conteúdos".</p>
    </div>
    <Card title="Conteúdos previstos" description="Clique para editar ou aprovar">
      {planned.length === 0 ? <Empty>Nada previsto neste mês.</Empty> : (
        <ul className="max-h-[36rem] divide-y divide-line overflow-y-auto text-sm">
          {planned.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => show(p.id)} className="flex w-full items-center gap-2 py-2.5 text-left hover:bg-canvas">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.title}</span>
                  <span className="block truncate text-xs text-muted">{p.client} · {when(p.scheduled_at).slice(0, 5)}</span>
                </span>
                <Badge tone={statusTone(p.status)}>{SOCIAL_STATUSES[p.status]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </div>
  )
}

function List({ client, show }: ViewProps) {
  const [status, setStatus] = useState('')
  const query = usePosts({ client_id: client, status })
  return (
    <>
      <div className="mb-4 max-w-56">
        <Select label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas</option>
          {Object.entries(SOCIAL_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>
      {query.isPending && <Loading />}
      {query.data?.posts.length === 0 && <Empty>Nenhum conteúdo.</Empty>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {query.data?.posts.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => show(p.id)} className="flex h-full w-full gap-3 rounded-2xl border border-line bg-surface p-3 text-left hover:border-brand">
              {p.cover ? <img src={p.cover} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-lg bg-canvas" />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{p.title}</span>
                <span className="block truncate text-xs text-muted">{p.client}</span>
                <span className={`block text-xs ${p.late ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>{when(p.scheduled_at)}</span>
                <Badge tone={statusTone(p.status)}>{SOCIAL_STATUSES[p.status]}</Badge>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {query.data && query.data.total > query.data.posts.length && <p className="mt-3 text-sm text-muted">Mostrando {query.data.posts.length} de {query.data.total}. Filtre por cliente ou situação.</p>}
    </>
  )
}

function upload(client: number, file: File) {
  const body = new FormData()
  body.append('client_id', String(client))
  body.append('file', file)
  return api<Asset>('/social/assets', 'POST', body)
}

function PostForm({ post, client, onClose, onSaved }: { post?: Post; client?: string; onClose: () => void; onSaved: (id: number) => void }) {
  const refresh = useRefresh()
  const options = useOptions()
  const [data, setData] = useState({
    client_id: String(post?.client_id ?? client ?? ''), title: post?.title ?? '', caption: post?.caption ?? '', format: post?.format ?? 'feed',
    scheduled_at: post?.scheduled_at ?? '', media_url: post?.media_url ?? '', assignee_id: String(post?.assignee_id ?? ''),
  })
  const [platforms, setPlatforms] = useState<string[]>(post?.platforms ?? ['instagram'])
  const [assets, setAssets] = useState<number[]>(post?.assets.map((a) => a.id) ?? [])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const library = useQuery({ queryKey: ['assets', data.client_id], queryFn: () => api<Asset[]>(`/social/assets?client_id=${data.client_id}`), enabled: !!data.client_id })
  const form = useSubmit(async () => {
    const saved = await api<Post>(post ? `/social/posts/${post.id}` : '/social/posts', post ? 'PATCH' : 'POST', {
      ...data, platforms, asset_ids: assets, scheduled_at: data.scheduled_at || null, media_url: data.media_url || null, assignee_id: data.assignee_id || null,
    })
    await refresh()
    onSaved(saved.id)
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => { setData({ ...data, [key]: e.target.value }); if (key === 'client_id') setAssets([]) } })

  const add = async (files: FileList) => {
    setError(''); setSending(true)
    try {
      for (const file of Array.from(files)) {
        const saved = await upload(Number(data.client_id), file)
        setAssets((list) => [...list, saved.id])
      }
    } catch (e) { setError(problem(e)) }
    setSending(false)
    await refresh()
  }

  return (
    <Modal title={post ? 'Editar conteúdo' : 'Novo conteúdo'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{error || (form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message))}</Alert>
        <Select label="Cliente do conteúdo" {...bind('client_id')} required>
          <option value="">Escolha</option>
          {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Field label="Título interno" {...bind('title')} required />
        <TextArea label="Legenda" rows={5} {...bind('caption')} />
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Redes</legend>
          <div className="flex flex-wrap gap-3">
            {Object.entries(NETWORKS).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand" checked={platforms.includes(k)} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, k] : platforms.filter((x) => x !== k))} />{l}</label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Formato" {...bind('format')}>{Object.entries(FORMATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Field label="Data e hora" type="datetime-local" {...bind('scheduled_at')} />
          <Select label="Responsável" {...bind('assignee_id')}><option value="">Sem responsável</option>{options.data?.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Field label="Link do vídeo (se passar de 10 MB)" type="url" placeholder="https://" {...bind('media_url')} />
        </div>
        {data.client_id && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Arquivos ({assets.length} escolhidos, na ordem de seleção)</legend>
            <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
              {library.data?.map((a) => {
                const position = assets.indexOf(a.id)
                return (
                  <button key={a.id} type="button" aria-pressed={position >= 0} aria-label={a.name} title={a.name}
                    onClick={() => setAssets(position >= 0 ? assets.filter((x) => x !== a.id) : [...assets, a.id])}
                    className={`relative grid h-16 w-16 place-items-center overflow-hidden rounded-lg border-2 text-xs ${position >= 0 ? 'border-brand' : 'border-line'}`}>
                    {a.mime.startsWith('image/') ? <img src={a.url} alt="" className="h-full w-full object-cover" /> : <span className="break-all p-1">{a.name}</span>}
                    {position >= 0 && <span className="absolute left-0 top-0 bg-brand px-1 text-white">{position + 1}</span>}
                  </button>
                )
              })}
            </div>
            <input type="file" multiple accept={ACCEPT} aria-label="Enviar arquivos" className="mt-2 block text-sm" onChange={(e) => { if (e.target.files?.length) void add(e.target.files); e.target.value = '' }} />
          </fieldset>
        )}
        {post && ['client', 'approved', 'scheduled'].includes(post.status) && <Alert tone="info">Se mudar legenda, redes, formato ou arquivos, o conteúdo volta para revisão e precisa de nova aprovação.</Alert>}
        <Button type="submit" disabled={form.busy || sending || platforms.length === 0}>{sending ? 'Enviando arquivo…' : 'Salvar'}</Button>
      </form>
    </Modal>
  )
}

function Entry({ event: e, zone }: { event: Post['events'][number]; zone: string }) {
  return (
    <li className={e.type === 'system' ? '' : 'rounded-lg bg-canvas p-2'}>
      <p className={e.type === 'system' ? 'text-muted [overflow-wrap:anywhere]' : 'whitespace-pre-wrap [overflow-wrap:anywhere]'}>{e.body}</p>
      <p className="text-xs text-muted">{e.author ?? '—'} · {formatDateTime(e.created_at, zone)}</p>
    </li>
  )
}

function PostModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { can, organization } = useSession()
  const refresh = useRefresh()
  const manage = can('social.manage')
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const query = useQuery({ queryKey: ['post', id], queryFn: () => api<Post>(`/social/posts/${id}`), retry: false })

  if (query.isError) return <Modal title="Conteúdo" onClose={onClose}><Alert>Conteúdo não encontrado.</Alert></Modal>
  if (!query.data) return <Modal title="Conteúdo" onClose={onClose}><Loading /></Modal>
  const post = query.data
  if (editing) return <PostForm post={post} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(problem(e)) }
    await refresh()
  }
  const setStatus = (status: SocialStatus) => run(() => api(`/social/posts/${id}/status`, 'POST', { status, ...(status === 'published' ? { published_url: url || null } : {}) }))
  const next: Partial<Record<SocialStatus, [SocialStatus, string][]>> = {
    draft: [['review', 'Enviar para revisão'], ['client', 'Enviar ao cliente']],
    review: [['client', 'Enviar ao cliente'], ['draft', 'Voltar a rascunho']],
    client: [['approved', 'Marcar como aprovado'], ['review', 'Retirar do cliente']],
    changes: [['review', 'Voltar para revisão'], ['client', 'Reenviar ao cliente']],
    approved: [['scheduled', 'Marcar como agendado'], ['published', 'Marcar como publicado']],
    scheduled: [['published', 'Marcar como publicado']],
    published: [['approved', 'Desfazer publicação']],
  }

  return (
    <Modal title={post.title} onClose={onClose}>
      <div className="space-y-3">
        <Alert>{error}</Alert>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Badge tone={statusTone(post.status)}>{SOCIAL_STATUSES[post.status]}</Badge>
          {post.client} · {when(post.scheduled_at)} · {post.platforms.map((p) => NETWORKS[p]).join(', ')} · {FORMATS[post.format]}{post.assignee && ` · ${post.assignee}`}
        </p>
        {post.approved_by && <p className="text-sm text-muted">Aprovado por {post.approved_by} em {formatDateTime(post.approved_at, organization.timezone)}</p>}
        <div className="space-y-2">{post.assets.map((a) => <Media key={a.id} asset={a} className="max-h-72 w-full" />)}</div>
        {post.media_url && <a href={post.media_url} target="_blank" rel="noopener noreferrer" className="block text-sm text-brand-ink underline">Abrir o vídeo</a>}
        {post.published_url && <a href={post.published_url} target="_blank" rel="noopener noreferrer" className="block text-sm text-brand-ink underline">Ver publicação</a>}
        {post.caption && <p className="whitespace-pre-wrap rounded-lg bg-canvas p-3 text-sm">{post.caption}</p>}
        {post.caption && (
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(post.caption!).then(() => setCopied(true))}><Copy size={14} />{copied ? 'Legenda copiada' : 'Copiar legenda'}</Button>
        )}
        {manage && post.publications.some((p) => p.status === 'done') && (
          <div className="space-y-2 rounded-lg border border-line p-3 text-sm">
            <p>Publicado por este sistema: {post.publications.filter((p) => p.status === 'done').map((p) => NETWORKS[p.platform]).join(' e ')}.</p>
            <Button variant="danger" onClick={() => window.confirm('Apagar o post das redes? Curtidas e comentários também são perdidos e não há como desfazer.') && void run(() => api(`/social/posts/${id}/publications`, 'DELETE'))}>Apagar das redes</Button>
          </div>
        )}
        {manage && (
          <>
            {(post.status === 'approved' || post.status === 'scheduled') && (
              <div className="space-y-2 rounded-lg border border-line p-3 text-sm">
                <p className="font-semibold">Publicação automática</p>
                {post.publications.map((p) => (
                  <p key={p.platform}>{NETWORKS[p.platform]}: {PUBLICATION[p.status]}{p.error && <span className="block break-all text-xs text-muted">{p.error}</span>}{p.permalink && <> · <a href={p.permalink} target="_blank" rel="noopener noreferrer" className="text-brand-ink underline">ver</a></>}</p>
                ))}
                {post.auto_problem && <p className="text-muted">{post.auto_problem}</p>}
                <div className="flex flex-wrap gap-2">
                  {!post.auto_problem && post.platforms.some((n) => (n === 'instagram' || n === 'facebook') && !post.publications.some((p) => p.platform === n && p.status === 'done')) && (!post.auto_publish || post.publications.some((p) => p.status === 'failed')) && (
                    <Button onClick={() => void run(() => api(`/social/posts/${id}/schedule`, 'POST'))}>{post.publications.some((p) => p.status === 'failed') ? 'Tentar de novo' : `Publicar em ${when(post.scheduled_at)}`}</Button>
                  )}
                  {post.auto_publish && <Button variant="secondary" onClick={() => void run(() => api(`/social/posts/${id}/schedule`, 'DELETE'))}>Cancelar publicação automática</Button>}
                </div>
              </div>
            )}
            {(post.status === 'approved' || post.status === 'scheduled') && !post.auto_publish && <Field label="Link da publicação (opcional)" type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {next[post.status]?.map(([status, label], i) => <Button key={status} variant={i === 0 ? 'primary' : 'secondary'} onClick={() => void setStatus(status)}>{label}</Button>)}
              {post.status !== 'published' && <Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button>}
              <Button variant="danger" onClick={() => window.confirm('Excluir este conteúdo?') && void api(`/social/posts/${id}`, 'DELETE').then(async () => { await refresh(); onClose() })}>Excluir</Button>
            </div>
          </>
        )}
        <section className="border-t border-line pt-3">
          <h3 className="mb-2 text-sm font-semibold">Comentários e histórico</h3>
          {manage && (
            <form className="mb-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/social/posts/${id}/comments`, 'POST', { body: comment })); setComment('') }}>
              <div className="flex-1"><Field label="Comentário interno" value={comment} onChange={(e) => setComment(e.target.value)} required maxLength={2000} /></div>
              <Button type="submit" variant="secondary">Comentar</Button>
            </form>
          )}
          <ul className="space-y-2 text-sm">
            {post.events.filter((e) => e.type !== 'system').map((e) => <Entry key={e.id} event={e} zone={organization.timezone} />)}
          </ul>
          {post.events.some((e) => e.type === 'system') && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-muted">Histórico ({post.events.filter((e) => e.type === 'system').length})</summary>
              <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                {post.events.filter((e) => e.type === 'system').map((e) => <Entry key={e.id} event={e} zone={organization.timezone} />)}
              </ul>
            </details>
          )}
        </section>
      </div>
    </Modal>
  )
}

function ShareModal({ client, onClose }: { client: number; onClose: () => void }) {
  const { can, organization } = useSession()
  const refresh = useRefresh()
  const [days, setDays] = useState('30')
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const links = useQuery({ queryKey: ['links', client], queryFn: () => api<{ id: number; created_at: string; expires_at: string }[]>(`/social/links?client_id=${client}`) })
  const form = useSubmit(async () => {
    const created = await api<{ url: string }>('/social/links', 'POST', { client_id: client, days: Number(days) })
    setUrl(created.url)
    setCopied(false)
    await refresh()
  })

  return (
    <Modal title="Link de aprovação do cliente" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">Quem tiver o link vê os conteúdos "Com o cliente", aprovados e agendados deste cliente, e pode aprovar ou pedir ajustes. Envie só para o cliente.</p>
        <Alert>{form.message}</Alert>
        {url && (
          <div className="space-y-2 rounded-lg border border-brand p-3">
            <p className="break-all" data-testid="approval-url">{url}</p>
            <Button onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}><Copy size={14} />{copied ? 'Copiado' : 'Copiar link'}</Button>
            <p className="text-xs text-muted">Copie agora: por segurança, ele não é mostrado de novo.</p>
          </div>
        )}
        {can('social.manage') && (
          <form onSubmit={form.submit} className="flex items-end gap-2">
            <Field label="Válido por (dias)" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} required />
            <Button type="submit" variant="secondary" disabled={form.busy}>Gerar novo link</Button>
          </form>
        )}
        <ul className="divide-y divide-line">
          {links.data?.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 py-2">
              <span>Criado em {formatDateTime(l.created_at, organization.timezone)} · vale até {formatDateTime(l.expires_at, organization.timezone)}</span>
              {can('social.manage') && <Button variant="danger" onClick={() => window.confirm('Cancelar este link?') && void api(`/social/links/${l.id}`, 'DELETE').then(refresh)}>Cancelar</Button>}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}

function Library({ client }: { client: number }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const manage = can('social.manage')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const query = useQuery({ queryKey: ['assets', String(client)], queryFn: () => api<Asset[]>(`/social/assets?client_id=${client}`) })

  const add = async (files: FileList) => {
    setError(''); setSending(true)
    try { for (const file of Array.from(files)) await upload(client, file) } catch (e) { setError(problem(e)) }
    setSending(false)
    await refresh()
  }
  const remove = async (id: number) => {
    setError('')
    try { await api(`/social/assets/${id}`, 'DELETE') } catch (e) { setError(problem(e)) }
    await refresh()
  }

  return (
    <Card title="Biblioteca" description="PNG, JPG, WEBP, MP4 ou PDF, até 10 MB cada.">
      <Alert>{error}</Alert>
      {manage && <input type="file" multiple accept={ACCEPT} aria-label="Enviar para a biblioteca" className="mb-4 block text-sm" disabled={sending} onChange={(e) => { if (e.target.files?.length) void add(e.target.files); e.target.value = '' }} />}
      {sending && <p className="text-sm text-muted">Enviando…</p>}
      {query.data?.length === 0 && <Empty>Nenhum arquivo.</Empty>}
      <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {query.data?.map((a) => (
          <li key={a.id} className="rounded-xl border border-line p-2">
            <Media asset={a} className="h-36 w-full" />
            <p className="mt-1 flex items-center gap-2 text-xs text-muted">
              <a href={a.url} download={a.name} className="min-w-0 flex-1 truncate hover:underline">{a.name}</a>
              {manage && <button type="button" aria-label={`Excluir ${a.name}`} onClick={() => window.confirm('Excluir o arquivo?') && void remove(a.id)}><Trash2 size={14} /></button>}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
