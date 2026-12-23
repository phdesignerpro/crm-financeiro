<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientDocument;
use App\Services\Audit;
use App\Support\ClientOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;

/** Arquivos privados: fora da pasta pública, com nome aleatório e sempre entregues como download. */
class ClientDocumentController extends Controller
{
    private const TYPES = ['pdf', 'docx', 'xlsx', 'png', 'jpg', 'jpeg', 'webp'];

    public function index(Client $client)
    {
        Gate::authorize('clients.view');

        return $client->documents()->with('uploader')
            // Contratos trazem valores: só para quem tem a permissão financeira.
            ->when(! Gate::allows('clients.financial'), fn ($q) => $q->where('category', '!=', 'contract'))
            ->latest('id')->get()->map(fn ($d) => $this->present($d));
    }

    public function store(Request $request, Client $client)
    {
        Gate::authorize('clients.manage');

        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'category' => ['required', Rule::in(array_keys(ClientOptions::DOCUMENT_CATEGORIES))],
            // Confere a extensão do nome e o tipo detectado pelo conteúdo.
            'file' => ['required', File::types(self::TYPES)->max(10 * 1024), 'extensions:'.implode(',', self::TYPES)],
        ]);

        if ($data['category'] === 'contract') {
            Gate::authorize('clients.financial');
        }

        $file = $request->file('file');
        $extension = strtolower($file->getClientOriginalExtension());
        $path = $file->storeAs("organizations/{$client->organization_id}/clients/{$client->id}", Str::random(40).".{$extension}", 'local');

        $document = $client->documents()->create([
            'title' => $data['title'],
            'category' => $data['category'],
            'original_name' => mb_substr(basename($file->getClientOriginalName()), -191),
            'path' => $path,
            'mime' => (string) $file->getMimeType(),
            'size' => $file->getSize(),
            'uploaded_by' => $request->user()->id,
        ]);

        $client->log("Arquivo anexado: {$document->title}.");
        Audit::record('client.document_added', $client, ['cliente' => $client->trade_name, 'arquivo' => $document->title]);

        return response()->json($this->present($document->load('uploader')), 201);
    }

    public function download(Client $client, ClientDocument $document)
    {
        $this->authorizeDocument($document);
        Gate::authorize('clients.view');

        abort_unless(Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->original_name);
    }

    public function destroy(Client $client, ClientDocument $document)
    {
        $this->authorizeDocument($document);
        Gate::authorize('clients.manage');

        Storage::disk('local')->delete($document->path);
        $document->delete();
        $client->log("Arquivo excluído: {$document->title}.");
        Audit::record('client.document_removed', $client, ['cliente' => $client->trade_name, 'arquivo' => $document->title]);

        return response()->noContent();
    }

    private function authorizeDocument(ClientDocument $document): void
    {
        if ($document->category === 'contract') {
            Gate::authorize('clients.financial');
        }
    }

    private function present(ClientDocument $document): array
    {
        return $document->only('id', 'title', 'category', 'original_name', 'size') + [
            'uploaded_by' => $document->uploader?->name,
            'created_at' => $document->created_at->toIso8601String(),
        ];
    }
}
