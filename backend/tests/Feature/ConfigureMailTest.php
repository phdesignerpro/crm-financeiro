<?php

namespace Tests\Feature;

use Dotenv\Dotenv;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ConfigureMailTest extends TestCase
{
    public function test_grava_a_senha_com_caracteres_especiais_sem_estragar_o_env(): void
    {
        Mail::fake();
        $file = tempnam(sys_get_temp_dir(), 'env');
        file_put_contents($file, "APP_NAME=\"PH\"\nMAIL_MAILER=log\nMAIL_PASSWORD=\n");
        $password = 'a"b$c\\d #e';

        $this->artisan('app:configurar-email', ['--arquivo' => $file])
            ->expectsQuestion('Endereço que envia', 'nao-responda@exemplo.test')
            ->expectsQuestion('Senha dessa caixa de e-mail (não aparece enquanto digita)', $password)
            ->expectsQuestion('Enviar o teste para qual e-mail?', 'dono@exemplo.test')
            ->assertSuccessful();

        $env = Dotenv::parse(file_get_contents($file));
        unlink($file);
        $this->assertSame(['smtp', $password, 'PH'], [$env['MAIL_MAILER'], $env['MAIL_PASSWORD'], $env['APP_NAME']]);
    }
}
