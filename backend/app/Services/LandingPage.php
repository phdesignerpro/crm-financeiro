<?php

namespace App\Services;

/** Resume uma página de destino para a análise. Lê só o HTML: não executa scripts nem mede o celular. */
class LandingPage
{
    public function __construct(private SiteProbe $probe) {}

    public function summary(string $url): array
    {
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        // Conversas e perfis não são páginas do cliente.
        if (preg_match('/(^|\.)(wa\.me|whatsapp\.com|instagram\.com|facebook\.com|fb\.me|m\.me)$/', $host)) {
            return ['url' => $url, 'destino' => 'Leva direto para conversa ou perfil, sem página própria.'];
        }

        $page = $this->probe->read($url);
        $html = mb_convert_encoding($page['body'], 'UTF-8', 'UTF-8');
        if ($html === '' || ($page['status'] ?? 0) >= 400) {
            return ['url' => $url, 'erro' => $page['error'] ?? "A página respondeu com status {$page['status']}."];
        }
        $clean = preg_replace('/<(script|style|noscript|svg)\b[^>]*>.*?<\/\1>/is', ' ', $html) ?? '';
        $text = fn (string $part) => trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags(str_replace('<', ' <', $part)), ENT_QUOTES | ENT_HTML5)) ?? '');
        $all = function (string $tag, int $limit) use ($clean, $text) {
            preg_match_all("/<{$tag}\\b[^>]*>(.*?)<\\/{$tag}>/is", $clean, $found);

            return array_values(array_filter(array_map($text, array_slice($found[1], 0, $limit))));
        };
        preg_match('/<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)/i', $html, $description);

        return [
            'url' => $url,
            'status' => $page['status'],
            'tempo_de_resposta_ms' => $page['ms'],
            'titulo' => $all('title', 1)[0] ?? null,
            'descricao' => isset($description[1]) ? $text($description[1]) : null,
            'h1' => $all('h1', 3),
            'h2' => $all('h2', 8),
            'botoes' => array_values(array_unique($all('button', 12))),
            'formularios' => substr_count(strtolower($clean), '<form'),
            'tem_link_de_whatsapp' => (bool) preg_match('/wa\.me|api\.whatsapp\.com|whatsapp:\/\//i', $html),
            'adaptada_para_celular' => str_contains(strtolower($html), 'name="viewport"') || str_contains(strtolower($html), "name='viewport'"),
            'tag_do_google' => (bool) preg_match('/googletagmanager\.com|gtag\(/i', $html),
            'pixel_da_meta' => str_contains($html, 'fbevents.js'),
            'texto_visivel' => mb_substr($text(preg_replace('/<head\b.*?<\/head>/is', ' ', $clean) ?? ''), 0, 3500),
        ];
    }
}
