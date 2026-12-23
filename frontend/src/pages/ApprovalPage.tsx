import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import Media from '../components/Media'
import { Alert, Badge, Button, Field, Loading, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { FORMATS, NETWORKS, SOCIAL_STATUSES, statusTone, when, type SocialStatus } from '../lib/social'

interface Item {
  id: number; title: string; caption: string | null; format: keyof typeof FORMATS; platforms: (keyof typeof NETWORKS)[]; status: SocialStatus
  media_url: string | null; scheduled_at: string | null; assets: { id: number; name: string; mime: string; url: string }[]; feedback: { author: string; body: string }[]
}
const NO_NAME = 'Escreva seu nome no topo da página.'

interface Data { agency: string; color: string; client: string; posts: Item[] }

/** Página pública do cliente: o código do link fica depois do # e nunca vai para o endereço do servidor. */
export default function ApprovalPage() {
  const token = window.location.hash.slice(1)
  const [name, setName] = useState('')
  const query = useQuery({ queryKey: ['approval', token], queryFn: () => api<Data>('/approval/lookup', 'POST', { token }), retry: false, enabled: !!token })

  if (!token || query.isError) return <main className="mx-auto max-w-md p-8"><Alert>{query.error?.message ?? 'Link inválido. Peça um novo à agência.'}</Alert></main>
  if (query.isPending) return <Loading />
  const data = query.data
  const pending = data.posts.filter((p) => p.status === 'client').length

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <header className="border-b-4 pb-3" style={{ borderColor: data.color }}>
        <p className="text-sm text-muted">{data.agency}</p>
        <h1 className="text-2xl font-semibold">Aprovação de conteúdos · {data.client}</h1>
        <p className="mt-1 text-sm text-muted">{pending ? `${pending} conteúdo(s) aguardando sua resposta.` : 'Nada aguardando sua resposta no momento.'}</p>
      </header>
      {pending > 0 && <Field label="Seu nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" />}
      {data.posts.map((post) => <Content key={post.id} post={post} token={token} name={name.trim()} done={() => query.refetch()} />)}
    </main>
  )
}

function Content({ post, token, name, done }: { post: Item; token: string; name: string; done: () => Promise<unknown> }) {
  const [comment, setComment] = useState('')
  const [asking, setAsking] = useState(false)
  const [missing, setMissing] = useState('')
  const form = useSubmit(async () => {
    await api('/approval/decide', 'POST', { token, post_id: post.id, decision: asking ? 'changes' : 'approve', name, comment })
    await done()
  })
  const send = () => {
    if (!name) return setMissing(NO_NAME)
    if (asking && !comment.trim()) return setMissing('Descreva o que precisa mudar.')
    setMissing('')
    void form.submit()
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{post.title}</h2>
        <Badge tone={statusTone(post.status)}>{post.status === 'client' ? 'Aguardando você' : SOCIAL_STATUSES[post.status]}</Badge>
      </div>
      <p className="text-xs text-muted">{when(post.scheduled_at)} · {post.platforms.map((p) => NETWORKS[p]).join(', ')} · {FORMATS[post.format]}</p>
      <div className="mt-3 space-y-2">{post.assets.map((a) => <Media key={a.id} asset={a} className="max-h-[28rem] w-full" />)}</div>
      {post.media_url && <a href={post.media_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-brand-ink underline">Abrir o vídeo</a>}
      {post.caption && <p className="mt-3 whitespace-pre-wrap text-sm">{post.caption}</p>}
      {post.feedback.map((f, i) => <p key={i} className="mt-2 rounded-lg bg-canvas p-2 text-sm"><strong>{f.author}:</strong> {f.body}</p>)}

      {post.status === 'client' && (
        <div className="mt-4 space-y-3 border-t border-line pt-3">
          <Alert>{(missing && !(name && missing === NO_NAME) ? missing : '') || (form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message))}</Alert>
          {asking && <TextArea label="O que precisa mudar?" value={comment} onChange={(e) => setComment(e.target.value)} autoFocus />}
          <div className="flex flex-wrap gap-2">
            {asking ? (
              <>
                <Button onClick={send} disabled={form.busy}>Enviar pedido de ajuste</Button>
                <Button variant="secondary" onClick={() => { setAsking(false); setMissing('') }}>Cancelar</Button>
              </>
            ) : (
              <>
                <Button onClick={send} disabled={form.busy}>Aprovar</Button>
                <Button variant="secondary" onClick={() => setAsking(true)}>Pedir ajustes</Button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
