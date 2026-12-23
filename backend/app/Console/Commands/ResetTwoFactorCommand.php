<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Audit;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ResetTwoFactorCommand extends Command
{
    protected $signature = 'app:reset-2fa {email}';

    protected $description = 'Desativa o 2FA de um usuário que perdeu o celular e os códigos de recuperação.';

    public function handle(): int
    {
        $user = User::where('email', mb_strtolower($this->argument('email')))->first();

        if (! $user) {
            $this->error('Usuário não encontrado.');

            return self::FAILURE;
        }

        if (! $this->confirm("Desativar o 2FA de {$user->email} e encerrar as sessões? Confirme a identidade antes.")) {
            return self::FAILURE;
        }

        $user->forceFill(['two_factor_secret' => null, 'two_factor_recovery_codes' => null, 'two_factor_confirmed_at' => null])->save();
        DB::table('sessions')->where('user_id', $user->id)->delete();
        Audit::record('auth.2fa_reset_cli', user: $user);
        $this->info('2FA desativado.');

        return self::SUCCESS;
    }
}
