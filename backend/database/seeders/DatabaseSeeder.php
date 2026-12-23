<?php

namespace Database\Seeders;

use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Database\Seeder;
use RuntimeException;

/** Somente para desenvolvimento local. Em produção use `php artisan app:install`. */
class DatabaseSeeder extends Seeder
{
    public function run(OrganizationProvisioner $provisioner): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('O seeder só pode ser executado com APP_ENV=local.');
        }

        if (User::exists()) {
            return;
        }

        $owner = User::create(['name' => 'Proprietário de Teste', 'email' => 'owner@exemplo.test', 'password' => 'SenhaLocal123']);
        $provisioner->create('Agência de Teste', $owner);
    }
}
