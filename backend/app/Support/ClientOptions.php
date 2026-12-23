<?php

namespace App\Support;

/** Listas fixas do módulo de clientes (chave => rótulo). */
final class ClientOptions
{
    public const STATUSES = ['onboarding' => 'Em implantação', 'active' => 'Ativo', 'paused' => 'Pausado', 'ended' => 'Encerrado'];

    public const SERVICE_TYPES = [
        'social_media' => 'Social media',
        'paid_traffic' => 'Tráfego pago',
        'web' => 'Sites e landing pages',
        'design' => 'Design',
        'consulting' => 'Consultoria',
        'other' => 'Outros',
    ];

    public const BILLING = ['monthly' => 'Mensal', 'one_time' => 'Avulso'];

    public const SERVICE_STATUSES = ['active' => 'Ativo', 'paused' => 'Pausado', 'ended' => 'Encerrado'];

    public const PLATFORMS = [
        'instagram' => 'Instagram', 'facebook' => 'Facebook', 'meta_ads' => 'Meta Ads', 'google_ads' => 'Google Ads',
        'google_analytics' => 'Google Analytics', 'tiktok' => 'TikTok', 'linkedin' => 'LinkedIn', 'website' => 'Site', 'other' => 'Outra',
    ];

    public const ACTIVITY_TYPES = ['note' => 'Anotação', 'call' => 'Ligação', 'meeting' => 'Reunião', 'email' => 'E-mail'];

    public const DOCUMENT_CATEGORIES = ['contract' => 'Contrato', 'document' => 'Documento'];
}
