<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** Organizações criadas na V0.1 recebem as permissões novas nas funções padrão (que são imutáveis). */
    public function up(): void
    {
        $added = [
            'owner' => ['clients.view', 'clients.manage', 'clients.financial', 'services.manage'],
            'admin' => ['clients.view', 'clients.manage', 'clients.financial', 'services.manage'],
            'manager' => ['clients.view', 'clients.manage', 'clients.financial', 'services.manage'],
            'member' => ['clients.view'],
        ];

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), $added[$role->key] ?? [])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void {}
};
