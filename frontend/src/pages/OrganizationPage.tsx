import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Button, Card, Field, PageHeader, Select, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { useSession } from '../lib/session'

const TIMEZONES = ['America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Belem', 'America/Fortaleza', 'America/Recife', 'America/Rio_Branco', 'America/Noronha']

export default function OrganizationPage() {
  const { organization, can } = useSession()
  const client = useQueryClient()
  const manage = can('organization.manage')
  const [name, setName] = useState(organization.name)
  const [color, setColor] = useState(organization.primary_color)
  const [timezone, setTimezone] = useState(organization.timezone)
  const [saved, setSaved] = useState(false)
  const refresh = () => client.invalidateQueries({ queryKey: ['me'] })

  const form = useSubmit(async () => {
    setSaved(false)
    await api('/organization', 'PATCH', { name, primary_color: color, timezone })
    await refresh()
    setSaved(true)
  })
  const [file, setFile] = useState<File | null>(null)
  const upload = useSubmit(async () => {
    const body = new FormData()
    body.append('logo', file!)
    await api('/organization/logo', 'POST', body)
    await refresh()
  })
  const removeLogo = useSubmit(async () => {
    await api('/organization/logo', 'DELETE')
    await refresh()
  })

  return (
    <>
      <PageHeader title="Organização" description="Dados e identidade visual da agência." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Dados">
          <form onSubmit={form.submit} className="space-y-4">
            {saved && <Alert tone="success">Alterações salvas.</Alert>}
            <Alert>{form.message}</Alert>
            <Field label="Nome da agência" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} disabled={!manage} required />
            <Field label="Cor principal" type="color" value={color} onChange={(e) => setColor(e.target.value)} error={form.field('primary_color')} disabled={!manage} />
            <Select label="Fuso horário" value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!manage}>
              {[...new Set([timezone, ...TIMEZONES])].map((t) => <option key={t}>{t}</option>)}
            </Select>
            {manage && <Button type="submit" disabled={form.busy}>Salvar</Button>}
          </form>
        </Card>
        <Card title="Logotipo" description="PNG, JPG ou WebP, até 1 MB.">
          <div className="space-y-4">
            <Alert>{upload.field('logo') ?? upload.message ?? removeLogo.message}</Alert>
            {organization.logo_url
              ? <img src={organization.logo_url} alt="Logotipo atual" className="h-20 w-20 rounded-xl border border-line bg-white object-contain p-1" />
              : <p className="text-sm text-muted">Nenhum logotipo enviado.</p>}
            {manage && (
              <form onSubmit={upload.submit} className="space-y-3">
                <Field label="Arquivo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <div className="flex gap-2">
                  <Button type="submit" disabled={!file || upload.busy}>Enviar</Button>
                  {organization.logo_url && <Button variant="secondary" onClick={() => removeLogo.submit()}>Remover</Button>}
                </div>
              </form>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
