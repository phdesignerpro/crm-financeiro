<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SocialAsset;
use Illuminate\Support\Facades\Storage;

/**
 * Entrega o arquivo à Meta por endereço temporário.
 * A assinatura vai no caminho, não em parâmetros: a CDN da hospedagem altera a consulta de URLs de imagem.
 * O Instagram só aceita JPEG, então PNG e WEBP são convertidos na hora.
 */
class MediaController extends Controller
{
    public static function url(int $asset, string $name, int $hours = 3): string
    {
        $expires = now()->addHours($hours)->timestamp;

        return rtrim(config('app.url'), '/')."/api/media/{$asset}/{$expires}/".self::signature($asset, $expires)."/{$name}";
    }

    private static function signature(int $asset, int $expires): string
    {
        return hash_hmac('sha256', "media|{$asset}|{$expires}", config('app.key'));
    }

    public function __invoke(int $asset, int $expires, string $signature, string $name)
    {
        abort_unless($expires >= now()->timestamp && hash_equals(self::signature($asset, $expires), $signature), 403);

        $file = SocialAsset::withoutGlobalScope('organization')->findOrFail($asset);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($file->path), 404);

        if (in_array($file->mime, ['image/png', 'image/webp'], true)) {
            $source = imagecreatefromstring($disk->get($file->path));
            abort_unless($source !== false, 404);
            // Transparência vira fundo branco.
            $canvas = imagecreatetruecolor(imagesx($source), imagesy($source));
            imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
            imagecopy($canvas, $source, 0, 0, 0, 0, imagesx($source), imagesy($source));
            ob_start();
            imagejpeg($canvas, null, 92);

            return response(ob_get_clean(), 200, ['Content-Type' => 'image/jpeg']);
        }

        abort_unless(str_starts_with($file->mime, 'image/') || str_starts_with($file->mime, 'video/'), 404);

        return response()->file($disk->path($file->path), ['Content-Type' => $file->mime]);
    }
}
