<?php

namespace Tests\Feature;

use Tests\TestCase;

class LegalPagesTest extends TestCase
{
    public function test_paginas_publicas_abrem_sem_login(): void
    {
        config(['app.contact_email' => 'contato@exemplo.test']);

        $this->get('/sobre')->assertOk()->assertSee('href="/privacidade"', false);
        $this->get('/privacidade')->assertOk()->assertSee('Uso Limitado')->assertSee('contato@exemplo.test');
        $this->get('/termos')->assertOk()->assertSee('Termos de Serviço');
    }
}
