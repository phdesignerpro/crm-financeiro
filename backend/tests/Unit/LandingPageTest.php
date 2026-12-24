<?php

namespace Tests\Unit;

use App\Services\LandingPage;
use App\Services\SiteProbe;
use PHPUnit\Framework\TestCase;

class LandingPageTest extends TestCase
{
    public function test_resume_o_que_importa_da_pagina(): void
    {
        $probe = new class extends SiteProbe
        {
            public function read(string $url): array
            {
                return ['url' => $url, 'status' => 200, 'ms' => 420, 'error' => null, 'body' => '<html><head><title>Advogado trabalhista</title><meta name="viewport" content="width=device-width"></head><body><script>x()</script><h1>Sem registro?</h1><form></form><a href="https://wa.me/55">Chamar</a></body></html>'];
            }
        };

        $page = (new LandingPage($probe))->summary('https://exemplo.test/lp');

        $this->assertSame('Advogado trabalhista', $page['titulo']);
        $this->assertSame(['Sem registro?'], $page['h1']);
        $this->assertSame(1, $page['formularios']);
        $this->assertTrue($page['tem_link_de_whatsapp']);
        $this->assertStringNotContainsString('x()', $page['texto_visivel']);
        $this->assertArrayHasKey('destino', (new LandingPage($probe))->summary('https://wa.me/5562999999999'));
    }

    public function test_endereco_interno_nao_e_lido(): void
    {
        $page = (new SiteProbe)->read('http://127.0.0.1/admin');

        $this->assertSame('', $page['body']);
        $this->assertSame('Endereço não permitido.', $page['error']);
    }
}
