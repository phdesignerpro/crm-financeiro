<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SocialAsset;
use Illuminate\Support\Facades\Storage;

/**
 * Entrega o arquivo à Meta por endereço assinado e temporário.
 * O Instagram só aceita JPEG, então PNG e WEBP são convertidos na hora.
 */
class MediaController extends Controller
{
    public function __invoke(int $asset, string $name)
    {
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
