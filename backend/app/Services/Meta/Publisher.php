<?php

namespace App\Services\Meta;

use App\Http\Controllers\Api\MediaController;
use App\Models\MetaSetting;
use App\Models\Organization;
use App\Models\SocialChannel;
use App\Models\SocialPost;
use App\Models\SocialPublication;
use App\Services\SocialFlow;
use App\Support\CurrentOrganization;
use App\Support\SocialOptions;

/**
 * Publica no Instagram e no Facebook os conteúdos aprovados e agendados.
 * A chamada final nunca é repetida sozinha: na dúvida, para e pede conferência.
 */
class Publisher
{
    public const PLATFORMS = ['instagram', 'facebook'];

    /** Depois disso o horário já perdeu o sentido (cron parado, por exemplo). */
    private const MAX_DELAY_HOURS = 6;

    public function __construct(private Graph $graph, private SocialFlow $flow) {}

    /** Por que este conteúdo não pode ser publicado sozinho (null = pode). */
    public function problem(SocialPost $post): ?string
    {
        $channel = SocialChannel::where('client_id', $post->client_id)->first();
        $targets = array_values(array_intersect($post->platforms, self::PLATFORMS));
        $media = $this->media($post);

        return match (true) {
            ! $channel || ! MetaSetting::exists() => 'Vincule a Página e o Instagram do cliente nas Integrações.',
            $targets === [] => 'A publicação automática vale só para Instagram e Facebook.',
            $post->scheduled_at === null => 'Defina data e hora.',
            in_array('instagram', $targets, true) && ! $channel->ig_user_id => 'A Página do cliente não tem Instagram profissional vinculado.',
            collect($media)->contains('type', 'other') => 'PDF não pode ser publicado. Use imagem ou vídeo.',
            $post->format === 'carousel' && (count($media) < 2 || count($media) > 10) => 'Carrossel precisa de 2 a 10 arquivos.',
            $post->format !== 'carousel' && count($media) > 1 => 'Este formato aceita um arquivo só. Use Carrossel para vários.',
            $post->format === 'feed' && ($media[0]['type'] ?? null) !== 'image' => 'O formato Imagem precisa de uma imagem.',
            in_array($post->format, ['reel', 'video'], true) && ($media[0]['type'] ?? null) !== 'video' => 'Este formato precisa de um vídeo MP4 (ou link direto do vídeo).',
            $post->format === 'story' && $media === [] => 'Stories precisa de uma imagem ou vídeo.',
            in_array('facebook', $targets, true) && in_array($post->format, ['story', 'reel'], true) => 'No Facebook, Stories e Reels precisam ser publicados manualmente. Desmarque o Facebook.',
            in_array('facebook', $targets, true) && $post->format === 'carousel' && collect($media)->contains('type', 'video') => 'No Facebook, o carrossel aceita só imagens.',
            default => null,
        };
    }

    /**
     * Apaga das redes o que este sistema publicou.
     *
     * @return list<string> erros; o que deu certo já fica registrado
     */
    public function remove(SocialPost $post): array
    {
        $channel = SocialChannel::where('client_id', $post->client_id)->first();
        $secret = MetaSetting::first()?->app_secret;
        $errors = [];

        foreach (SocialPublication::where('post_id', $post->id)->where('status', 'done')->whereNotNull('external_id')->get() as $publication) {
            $network = SocialOptions::PLATFORMS[$publication->platform];
            try {
                if (! $channel) {
                    throw new MetaException('A Página do cliente não está mais vinculada.');
                }
                $this->graph->delete($publication->external_id, $channel->page_token, $secret);
                $publication->delete();
                $post->log("Apagado do {$network}.");
            } catch (MetaException $e) {
                $errors[] = "{$network}: {$e->getMessage()}";
            }
        }

        if (! SocialPublication::where('post_id', $post->id)->where('status', 'done')->exists()) {
            $post->published_url = null;
            $this->flow->setStatus($post, 'approved');
            $post->save();
        }

        return $errors;
    }

    /** Cron de um em um minuto. */
    public function publishDue(): void
    {
        $started = time();

        // Interrompida no meio da chamada final: não se sabe se saiu.
        SocialPublication::withoutGlobalScope('organization')->where('status', 'publishing')->where('updated_at', '<=', now()->subMinutes(10))
            ->get()->each(function (SocialPublication $p) {
                $this->context($p->organization_id);
                $this->fail($p, 'Não foi possível confirmar se publicou. Confira na rede antes de tentar de novo.');
            });

        $due = SocialPublication::withoutGlobalScope('organization')->whereIn('status', ['pending', 'processing'])
            ->whereIn('post_id', SocialPost::withoutGlobalScope('organization')->where('auto_publish', true)->where('status', 'scheduled')->where('scheduled_at', '<=', now())->select('id'))
            ->orderBy('updated_at')->limit(20)->get();

        foreach ($due as $publication) {
            if (time() - $started > 90) {
                return;
            }
            $this->context($publication->organization_id);
            $this->publish($publication);
        }
    }

    public function publish(SocialPublication $publication): void
    {
        $post = SocialPost::with(['assets', 'client'])->find($publication->post_id);
        if (! $post || ! $post->auto_publish || $post->status !== 'scheduled' || $post->client->trashed()) {
            return;
        }
        if ($publication->status === 'pending' && $post->scheduled_at->lt(now()->subHours(self::MAX_DELAY_HOURS))) {
            $this->fail($publication, 'O horário passou há mais de '.self::MAX_DELAY_HOURS.' horas. Reagende.');

            return;
        }
        if ($problem = $this->problem($post)) {
            $this->fail($publication, $problem);

            return;
        }

        // Só um processo pega cada publicação.
        $claimed = SocialPublication::whereKey($publication->id)->where('status', $publication->status)->update(['status' => 'publishing', 'updated_at' => now()]);
        if (! $claimed) {
            return;
        }
        $publication->status = 'publishing';

        try {
            $channel = SocialChannel::where('client_id', $post->client_id)->firstOrFail();
            $publication->platform === 'instagram' ? $this->instagram($post, $channel, $publication) : $this->facebook($post, $channel, $publication);
        } catch (MetaException $e) {
            $this->fail($publication, $e->uncertain ? $e->getMessage().' Confira na rede antes de tentar de novo.' : $e->getMessage());

            return;
        }

        if ($publication->status === 'done') {
            $this->finish($post);
        }
    }

    private function instagram(SocialPost $post, SocialChannel $channel, SocialPublication $publication): void
    {
        [$token, $secret] = [$channel->page_token, MetaSetting::first()?->app_secret];
        $ig = $channel->ig_user_id;

        if (! $publication->container_id) {
            $publication->container_id = $this->container($post, $ig, $token, $secret);
            $publication->save();
        }

        // A Meta processa o arquivo antes de publicar (vídeo pode levar minutos).
        $status = $this->graph->get($publication->container_id, $token, $secret, ['fields' => 'status_code,status'])['status_code'] ?? '';
        if ($status === 'IN_PROGRESS') {
            if ($post->scheduled_at->lt(now()->subHours(self::MAX_DELAY_HOURS))) {
                throw new MetaException('A Meta demorou demais para processar o arquivo.');
            }
            // Volta a consultar na próxima rodada.
            SocialPublication::whereKey($publication->id)->update(['status' => 'processing']);
            $publication->status = 'processing';

            return;
        }
        if ($status !== 'FINISHED') {
            $publication->container_id = null;

            throw new MetaException('A Meta não aceitou o arquivo. Confira formato, proporção e tamanho.');
        }

        $media = $this->graph->post("{$ig}/media_publish", $token, $secret, ['creation_id' => $publication->container_id]);
        $publication->forceFill(['status' => 'done', 'external_id' => $media['id'] ?? null, 'error' => null])->save();

        try {
            $publication->update(['permalink' => $this->graph->get($publication->external_id, $token, $secret, ['fields' => 'permalink'])['permalink'] ?? null]);
        } catch (MetaException) {
            // Já publicou; o link é só conveniência.
        }
    }

    private function container(SocialPost $post, string $ig, string $token, ?string $secret): string
    {
        $media = $this->media($post);
        $create = fn (array $params) => (string) ($this->graph->post("{$ig}/media", $token, $secret, $params)['id'] ?? throw new MetaException('A Meta não criou a mídia.'));
        $source = fn (array $m) => $m['type'] === 'video' ? ['video_url' => $m['url']] : ['image_url' => $m['url']];
        $caption = ['caption' => (string) $post->caption];

        return match ($post->format) {
            'story' => $create($source($media[0]) + ['media_type' => 'STORIES']),
            'reel', 'video' => $create($source($media[0]) + $caption + ['media_type' => 'REELS']),
            'carousel' => $create($caption + [
                'media_type' => 'CAROUSEL',
                'children' => implode(',', array_map(fn ($m) => $create($source($m) + ['is_carousel_item' => 'true'] + ($m['type'] === 'video' ? ['media_type' => 'VIDEO'] : [])), $media)),
            ]),
            default => $create($source($media[0]) + $caption),
        };
    }

    private function facebook(SocialPost $post, SocialChannel $channel, SocialPublication $publication): void
    {
        [$token, $secret, $page] = [$channel->page_token, MetaSetting::first()?->app_secret, $channel->page_id];
        $media = $this->media($post);
        $caption = (string) $post->caption;

        if ($media === []) {
            $result = $this->graph->post("{$page}/feed", $token, $secret, ['message' => $caption]);
        } elseif ($media[0]['type'] === 'video') {
            $result = $this->graph->post("{$page}/videos", $token, $secret, ['file_url' => $media[0]['url'], 'description' => $caption]);
        } elseif (count($media) === 1) {
            $result = $this->graph->post("{$page}/photos", $token, $secret, ['url' => $media[0]['url'], 'caption' => $caption]);
        } else {
            // Fotos entram ocultas e só aparecem na postagem final.
            $params = ['message' => $caption];
            foreach ($media as $i => $item) {
                $photo = $this->graph->post("{$page}/photos", $token, $secret, ['url' => $item['url'], 'published' => 'false']);
                $params["attached_media[{$i}]"] = json_encode(['media_fbid' => $photo['id'] ?? null]);
            }
            $result = $this->graph->post("{$page}/feed", $token, $secret, $params);
        }

        $id = $result['post_id'] ?? $result['id'] ?? null;
        $publication->forceFill(['status' => 'done', 'external_id' => $id, 'error' => null, 'permalink' => $id ? "https://www.facebook.com/{$id}" : null])->save();
    }

    /** @return list<array{type: string, url: string}> endereços temporários que a Meta baixa */
    private function media(SocialPost $post): array
    {
        $items = $post->assets->map(function ($asset) {
            $type = str_starts_with($asset->mime, 'image/') ? 'image' : (str_starts_with($asset->mime, 'video/') ? 'video' : 'other');

            return ['type' => $type, 'url' => MediaController::url($asset->id, $type === 'video' ? 'video.mp4' : 'imagem.jpg')];
        })->values()->all();

        // Vídeo grande hospedado fora: link direto informado no conteúdo.
        return $items === [] && $post->media_url && in_array($post->format, ['reel', 'video', 'story'], true)
            ? [['type' => 'video', 'url' => $post->media_url]]
            : $items;
    }

    private function fail(SocialPublication $publication, string $message): void
    {
        $publication->forceFill(['status' => 'failed', 'error' => mb_substr($message, 0, 300), 'container_id' => null])->save();
        $post = SocialPost::find($publication->post_id);
        if ($post) {
            $network = SocialOptions::PLATFORMS[$publication->platform];
            $post->log("Falha ao publicar no {$network}: {$message}", 'system', 'Publicação automática');
            $this->flow->notify($post, "Falha ao publicar no {$network}: {$post->title}");
        }
    }

    private function finish(SocialPost $post): void
    {
        $publications = SocialPublication::where('post_id', $post->id)->get();
        if ($publications->contains(fn ($p) => $p->status !== 'done')) {
            return;
        }
        $post->published_url = $publications->pluck('permalink')->filter()->first();
        $post->auto_publish = false;
        $this->flow->setStatus($post, 'published', 'Publicação automática');
        $post->save();
        $this->flow->notify($post, "Publicado: {$post->title}");
    }

    private function context(int $organization): void
    {
        app(CurrentOrganization::class)->set(Organization::findOrFail($organization));
    }
}
