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
        'audit.view' => ['Auditoria', 'Consultar os registros de auditoria'],
    ];

    public const OWNER = 'owner';

    /** Funções criadas automaticamente em toda organização. */
    public static function defaultRoles(): array
    {
        return [
            self::OWNER => ['name' => 'Proprietário', 'permissions' => self::all()],
            'admin' => ['name' => 'Administrador', 'permissions' => self::all()],
            'manager' => ['name' => 'Gestor', 'permissions' => ['organization.view', 'users.view', 'roles.view']],
            'member' => ['name' => 'Colaborador', 'permissions' => ['organization.view']],
        ];
    }

    public static function all(): array
    {
        return array_keys(self::CATALOG);
    }
}
