<?php

namespace App\Support;

/**
 * Catálogo único de permissões. Novos módulos registram aqui as suas permissões.
 */
final class Permissions
{
    public const CATALOG = [
        'organization.view' => ['Organização', 'Ver os dados da organização'],
        'organization.manage' => ['Organização', 'Alterar dados e identidade visual'],
        'users.view' => ['Usuários', 'Ver usuários e convites'],
        'users.manage' => ['Usuários', 'Convidar, editar e desativar usuários'],
        'roles.view' => ['Funções', 'Ver funções e permissões'],
        'roles.manage' => ['Funções', 'Criar e editar funções personalizadas'],
        'clients.view' => ['Clientes', 'Ver clientes, contatos e histórico'],
        'clients.manage' => ['Clientes', 'Cadastrar e editar clientes'],
        'clients.financial' => ['Clientes', 'Ver e editar valores e contratos'],
        'services.manage' => ['Clientes', 'Gerenciar o catálogo de serviços'],
        'crm.view' => ['CRM', 'Ver leads, propostas e relatórios de vendas'],
        'crm.manage' => ['CRM', 'Cadastrar e movimentar leads e propostas'],
        'crm.settings' => ['CRM', 'Personalizar as etapas do funil'],
        'projects.view' => ['Projetos', 'Ver projetos, tarefas e horas'],
        'projects.work' => ['Projetos', 'Atualizar tarefas, comentar, anexar e registrar horas'],
        'projects.manage' => ['Projetos', 'Criar, editar e excluir projetos, tarefas e modelos'],
        'finance.view' => ['Financeiro', 'Ver receitas, despesas, lucro e relatórios'],
        'finance.manage' => ['Financeiro', 'Lançar, baixar, editar e excluir lançamentos'],
        'social.view' => ['Social media', 'Ver conteúdos, biblioteca e links de aprovação'],
        'social.manage' => ['Social media', 'Criar, editar, enviar para aprovação e publicar conteúdos'],
        'traffic.view' => ['Tráfego pago', 'Ver contas, campanhas e resultados'],
        'traffic.manage' => ['Tráfego pago', 'Cadastrar contas, importar resultados e anotar otimizações'],
        'sites.view' => ['Sites', 'Ver sites, vencimentos e monitoramento'],
        'sites.manage' => ['Sites', 'Cadastrar sites, vencimentos e manutenções'],
        'reports.view' => ['Relatórios', 'Ver e baixar relatórios'],
        'reports.manage' => ['Relatórios', 'Gerar, editar e compartilhar relatórios'],
        'ai.use' => ['Inteligência', 'Pedir análises à IA'],
        'ai.manage' => ['Inteligência', 'Configurar provedor, chave e limites da IA'],
        'integrations.manage' => ['Integrações', 'Conectar a Meta e o Google e vincular contas e Páginas'],
        'audit.view' => ['Auditoria', 'Consultar os registros de auditoria'],
    ];

    public const OWNER = 'owner';

    /** Funções criadas automaticamente em toda organização. */
    public static function defaultRoles(): array
    {
        return [
            self::OWNER => ['name' => 'Proprietário', 'permissions' => self::all()],
            'admin' => ['name' => 'Administrador', 'permissions' => self::all()],
            'manager' => ['name' => 'Gestor', 'permissions' => [
                'organization.view', 'users.view', 'roles.view',
                'clients.view', 'clients.manage', 'clients.financial', 'services.manage',
                'crm.view', 'crm.manage', 'crm.settings',
                'projects.view', 'projects.work', 'projects.manage', 'social.view', 'social.manage',
                'traffic.view', 'traffic.manage',
                'sites.view', 'sites.manage',
                'reports.view', 'reports.manage', 'ai.use',
            ]],
            'member' => ['name' => 'Colaborador', 'permissions' => ['organization.view', 'clients.view', 'projects.view', 'projects.work', 'social.view', 'social.manage', 'traffic.view', 'traffic.manage', 'sites.view', 'sites.manage', 'reports.view']],
        ];
    }

    public static function all(): array
    {
        return array_keys(self::CATALOG);
    }
}
