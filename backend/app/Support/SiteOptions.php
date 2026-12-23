<?php

namespace App\Support;

class SiteOptions
{
    public const TYPES = ['site' => 'Site', 'landing' => 'Landing page', 'store' => 'Loja virtual', 'other' => 'Outro'];

    public const KINDS = ['domain' => 'Domínio', 'hosting' => 'Hospedagem', 'ssl' => 'Certificado SSL', 'license' => 'Licença', 'other' => 'Outro serviço'];
}
