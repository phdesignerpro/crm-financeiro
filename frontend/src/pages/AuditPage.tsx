import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Button, Card, Loading, PageHeader } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime, useSession } from '../lib/session'
import type { AuditEntry, Paginated } from '../lib/types'

const ACTIONS: Record<string, string> = {
  'auth.login': 'Entrou no sistema',
  'auth.logout': 'Saiu do sistema',
  'auth.failed': 'Tentativa de login com senha incorreta',
  'auth.password_changed': 'Alterou a senha',
  'auth.password_reset': 'Redefiniu a senha',
  'auth.sessions_revoked': 'Encerrou sessões',
  'auth.2fa_enabled': 'Ativou a verificação em duas etapas',
  'auth.2fa_disabled': 'Desativou a verificação em duas etapas',
  'auth.2fa_reset_cli': 'Verificação em duas etapas removida pelo servidor',
  'organization.updated': 'Alterou a organização',
  'organization.logo_updated': 'Alterou o logotipo',
  'organization.logo_removed': 'Removeu o logotipo',
  'member.updated': 'Alterou o acesso de um usuário',
  'invitation.created': 'Criou um convite',
  'invitation.revoked': 'Cancelou um convite',
  'invitation.accepted': 'Aceitou um convite',
  'client.created': 'Cadastrou um cliente',
  'client.updated': 'Alterou um cliente',
  'client.deleted': 'Excluiu um cliente',
  'client.service_added': 'Adicionou um serviço a um cliente',
  'client.service_updated': 'Alterou um serviço contratado',
  'client.service_removed': 'Removeu um serviço contratado',
  'client.document_added': 'Anexou um arquivo',
  'client.document_removed': 'Excluiu um arquivo',
  'lead.created': 'Cadastrou um lead',
  'lead.converted': 'Converteu um lead em cliente',
  'lead.deleted': 'Excluiu um lead',
  'proposal.created': 'Criou uma proposta',
  'proposal.status_changed': 'Mudou a situação de uma proposta',
  'crm.stage_created': 'Criou uma etapa do funil',
  'crm.stage_updated': 'Alterou uma etapa do funil',
  'crm.stage_deleted': 'Excluiu uma etapa do funil',
  'project.created': 'Criou um projeto',
  'project.deleted': 'Excluiu um projeto',
  'finance.created': 'Criou um lançamento',
  'finance.updated': 'Alterou um lançamento',
  'finance.paid': 'Deu baixa em um lançamento',
  'finance.unpaid': 'Estornou uma baixa',
  'finance.deleted': 'Excluiu um lançamento',
  'finance.exported': 'Exportou dados financeiros',
  'finance.recurrence_saved': 'Salvou um lançamento recorrente',
  'finance.settings_saved': 'Alterou imposto e saldo inicial',
  'finance.invoiced': 'Marcou receitas com nota',
  'integration.configured': 'Integração configurada',
  'social.deleted': 'Excluiu um conteúdo',
  'social.link_created': 'Gerou um link de aprovação',
  'social.link_revoked': 'Cancelou um link de aprovação',
  'traffic.imported': 'Importou resultados de anúncios',
  'traffic.cleared': 'Apagou resultados de anúncios',
  'traffic.account_deleted': 'Excluiu uma conta de anúncios',
  'site.deleted': 'Excluiu um site',
  'report.deleted': 'Excluiu um relatório',
  'report.link_created': 'Gerou um link de relatório',
  'report.link_revoked': 'Cancelou um link de relatório',
  'ai.configured': 'Configurou a inteligência artificial',
  'ai.removed': 'Removeu a chave de IA',
  'social.unpublished': 'Apagou post das redes',
  'integration.connected': 'Integração conectada',
  'integration.removed': 'Integração removida',
  'integration.page_linked': 'Página vinculada a cliente',
  'integration.account_linked': 'Conta de anúncios vinculada',
  'service.created': 'Criou um serviço no catálogo',
  'service.updated': 'Alterou um serviço do catálogo',
  'role.created': 'Criou uma função',
  'role.updated': 'Alterou uma função',
  'role.deleted': 'Excluiu uma função',
}

export default function AuditPage() {
  const { organization } = useSession()
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['audit', page], queryFn: () => api<Paginated<AuditEntry>>(`/audit-logs?page=${page}`), placeholderData: keepPreviousData })

  return (
    <>
      <PageHeader title="Auditoria" description="Acessos e alterações importantes, do mais recente ao mais antigo." />
      <Card>
        {query.isPending ? <Loading /> : query.isError ? <Alert>{query.error.message}</Alert> : (
          <>
            <div className="overflow-x-auto">
              <table className="table-stack w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-medium">Data</th><th className="py-2 pr-4 font-medium">Usuário</th><th className="py-2 pr-4 font-medium">Ação</th><th className="py-2 font-medium">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((log) => (
                    <tr key={log.id} className="border-b border-line align-top last:border-0">
                      <td className="whitespace-nowrap py-2 pr-4 text-muted">{formatDateTime(log.created_at, organization.timezone)}</td>
                      <td data-label="Usuário" className="py-2 pr-4">{log.user ?? '—'}</td>
                      <td data-label="Ação" className="py-2 pr-4">
                        <span className="min-w-0">
                          {ACTIONS[log.action] ?? log.action}
                          {log.details && <span className="block max-w-[13rem] truncate text-xs text-muted sm:max-w-md" title={JSON.stringify(log.details)}>{Object.values(log.details).flat().filter((v) => typeof v === 'string').join(' · ')}</span>}
                        </span>
                      </td>
                      <td data-label="IP" className="py-2 text-muted">{log.ip_address}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {query.data.last_page > 1 && (
              <div className="mt-4 flex items-center justify-end gap-2 text-sm">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <span className="text-muted">{query.data.current_page} de {query.data.last_page}</span>
                <Button variant="secondary" disabled={page >= query.data.last_page} onClick={() => setPage(page + 1)}>Próxima</Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  )
}
