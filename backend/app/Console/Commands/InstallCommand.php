<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

class InstallCommand extends Command
{
    protected $signature = 'app:install {--organization=} {--name=} {--email=}';

    protected $description = 'Cria a primeira organização e o usuário proprietário (executar uma única vez).';

    public function handle(OrganizationProvisioner $provisioner): int
    {
        if (User::exists()) {
            $this->error('Já existe um usuário cadastrado. A instalação inicial não pode ser repetida.');

            return self::FAILURE;
        }

        $data = [
            'organization' => $this->option('organization') ?: $this->ask('Nome da agência', 'PH Growth'),
            'name' => $this->option('name') ?: $this->ask('Seu nome'),
            'email' => Str::lower((string) ($this->option('email') ?: $this->ask('Seu e-mail'))),
            // A senha nunca é aceita como argumento, para não ficar no histórico do terminal.
            'password' => $this->secret('Senha (mín. 12 caracteres, com maiúscula, minúscula e número)'),
        ];
        $data['password_confirmation'] = $this->secret('Repita a senha');

        $validator = Validator::make($data, [
            'organization' => ['required', 'string', 'max:120'],
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:191'],
            'password' => ['required', 'confirmed', Password::default()],
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        DB::transaction(function () use ($data, $provisioner) {
            $user = User::create(['name' => $data['name'], 'email' => $data['email'], 'password' => $data['password']]);
            $provisioner->create($data['organization'], $user);
        });

        $this->info('Instalação concluída. Acesse '.config('app.url').' e entre com o e-mail informado.');

        return self::SUCCESS;
    }
}
