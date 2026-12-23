<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\SocialAsset;
use App\Models\SocialPost;
use App\Support\SocialOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Biblioteca por cliente, em armazenamento privado. */
class SocialAssetController extends Controller
{
    public function index(Request $request)
    {
        Gate::authorize('social.view');

        $client = $request->validate(['client_id' => ['required', 'integer']])['client_id'];

        return SocialAsset::where('client_id', $client)->latest('id')->limit(200)->get()->map(fn ($a) => self::present($a));
    }

    public function store(Request $request)
    {
        Gate::authorize('social.manage');

        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            // Extensão e tipo detectado pelo conteúdo.
            'file' => ['required', File::types(SocialOptions::FILE_TYPES)->max(10 * 1024), 'extensions:'.implode(',', SocialOptions::FILE_TYPES)],
        ]);
        $client = Client::findOrFail($data['client_id']);
        $file = $request->file('file');
        $path = $file->storeAs("organizations/{$client->organization_id}/social/{$client->id}", Str::random(40).'.'.strtolower($file->getClientOriginalExtension()), 'local');

        $asset = SocialAsset::create([
            'client_id' => $client->id, 'name' => mb_substr(basename($file->getClientOriginalName()), -191), 'path' => $path,
            'mime' => (string) $file->getMimeType(), 'size' => $file->getSize(), 'uploaded_by' => $request->user()->id,
        ]);

        return response()->json(self::present($asset), 201);
    }

    public function file(SocialAsset $asset)
    {
        Gate::authorize('social.view');

        return self::send($asset);
    }

    public function destroy(SocialAsset $asset)
    {
        Gate::authorize('social.manage');

        $used = SocialPost::whereHas('assets', fn ($q) => $q->where('social_assets.id', $asset->id))->exists();
        abort_if($used, 422, 'Arquivo em uso em um conteúdo.');

        Storage::disk('local')->delete($asset->path);
        $asset->delete();

        return response()->noContent();
    }

    /** Imagem e vídeo abrem na tela; o restante é baixado. */
    public static function send(SocialAsset $asset): BinaryFileResponse
    {
        abort_unless(Storage::disk('local')->exists($asset->path), 404);

        $inline = in_array($asset->mime, ['image/png', 'image/jpeg', 'image/webp', 'video/mp4'], true);
        $response = response()->file(Storage::disk('local')->path($asset->path), [
            'Content-Type' => $inline ? $asset->mime : 'application/octet-stream',
        ]);

        return $response->setContentDisposition($inline ? 'inline' : 'attachment', $asset->name, 'arquivo');
    }

    public static function present(SocialAsset $asset): array
    {
        return $asset->only('id', 'name', 'mime', 'size') + ['url' => "/api/social/assets/{$asset->id}/file"];
    }
}
