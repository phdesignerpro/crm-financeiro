<?php

namespace App\Support;

final class SocialOptions
{
    public const STATUSES = [
        'draft' => 'Rascunho', 'review' => 'Revisão interna', 'client' => 'Com o cliente', 'changes' => 'Ajustes pedidos',
        'approved' => 'Aprovado', 'scheduled' => 'Agendado', 'published' => 'Publicado',
    ];

    public const PLATFORMS = ['instagram' => 'Instagram', 'facebook' => 'Facebook', 'tiktok' => 'TikTok', 'linkedin' => 'LinkedIn', 'youtube' => 'YouTube'];

    public const FORMATS = ['feed' => 'Imagem', 'carousel' => 'Carrossel', 'reel' => 'Reels/vídeo curto', 'story' => 'Stories', 'video' => 'Vídeo'];

    /** Situações que o cliente enxerga no link de aprovação. */
    public const CLIENT_VISIBLE = ['client', 'changes', 'approved', 'scheduled'];

    public const FILE_TYPES = ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'pdf'];
}
