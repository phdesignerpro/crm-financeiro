import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, FolderOpen, FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { Alert, Button, Card, Field, Loading, Modal, useSubmit } from './ui'

interface Folder { id: number; name: string; url: string }

/** As pastas que a agência costuma criar para cada cliente. */
const DEFAULTS = ['Pasta do cliente', 'Materiais', 'Documentos', 'Calendário editorial', 'Conteúdos', 'Relatórios']

export default function ClientFolders({ clientId }: { clientId: number }) {
  const { can } = useSession()
  const client = useQueryClient()
  const manage = can('clients.manage')
  const query = useQuery({ queryKey: ['folders', clientId], queryFn: () => api<Folder[]>(`/clients/${clientId}/folders`) })
  const [editing, setEditing] = useState<{ id?: number; name: string; url: string } | null>(null)
  const refresh = () => Promise.all(['folders', 'activities'].map((key) => client.invalidateQueries({ queryKey: [key] })))
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>

  const folders = query.data
  const missing = manage ? DEFAULTS.filter((name) => !folders.some((f) => f.name === name)) : []
  const remove = async (folder: Folder) => {
    if (!window.confirm(`Remover o link "${folder.name}"? A pasta no Drive não é apagada.`)) return
    await api(`/clients/${clientId}/folders/${folder.id}`, 'DELETE')
    await refresh()
  }

  return (
    <Card title="Pastas no Google Drive" description="Guarda só o link: os arquivos continuam no Drive e não ocupam a hospedagem. Quem abre precisa ter acesso à pasta no Drive.">
      {folders.length === 0 && !manage && <p className="text-sm text-muted">Nenhuma pasta vinculada.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {folders.map((f) => (
          <li key={f.id} className="rounded-xl border border-line bg-canvas p-3 text-sm">
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 font-medium hover:underline">
              <FolderOpen size={18} className="shrink-0 text-brand-ink" />{f.name}<ExternalLink size={14} className="shrink-0 text-muted" />
            </a>
            {manage && (
              <div className="mt-2 flex gap-3 text-xs text-muted">
                <button type="button" className="hover:underline" onClick={() => setEditing(f)}>Editar</button>
                <button type="button" className="hover:underline" onClick={() => void remove(f)}>Remover</button>
              </div>
            )}
          </li>
        ))}
        {missing.map((name) => (
          <li key={name}>
            <button type="button" className="flex h-full w-full items-center gap-2 rounded-xl border border-dashed border-line p-3 text-left text-sm text-muted hover:bg-canvas" onClick={() => setEditing({ name, url: '' })}>
              <FolderPlus size={18} className="shrink-0" />{name}: colar link
            </button>
          </li>
        ))}
      </ul>
      {manage && <Button variant="secondary" className="mt-3" onClick={() => setEditing({ name: '', url: '' })}>Outra pasta</Button>}
      {editing && <FolderModal clientId={clientId} folder={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </Card>
  )
}

function FolderModal({ clientId, folder, onClose, onSaved }: { clientId: number; folder: { id?: number; name: string; url: string }; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [name, setName] = useState(folder.name)
  const [url, setUrl] = useState(folder.url)
  const form = useSubmit(async () => {
    await api(`/clients/${clientId}/folders${folder.id ? `/${folder.id}` : ''}`, folder.id ? 'PATCH' : 'POST', { name, url: url.trim() })
    await onSaved()
    onClose()
  })
  return (
    <Modal title={folder.id ? 'Editar pasta' : 'Vincular pasta'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
        <Field label="Link do Drive" type="url" placeholder="https://drive.google.com/drive/folders/..." value={url} onChange={(e) => setUrl(e.target.value)} error={form.field('url')} required />
        <p className="text-xs text-muted">No Drive, clique com o botão direito na pasta, em Compartilhar, e copie o link.</p>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
