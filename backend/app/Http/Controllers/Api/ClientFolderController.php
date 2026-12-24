<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientFolder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Atalhos para as pastas do cliente no Google Drive (ou outro serviço). */
class ClientFolderController extends Controller
{
    public function index(Client $client)
    {
        Gate::authorize('clients.view');

        return $client->folders()->orderBy('id')->get(['id', 'name', 'url']);
    }

    public function store(Request $request, Client $client)
    {
        return response()->json($this->save($request, $client, $client->folders()->make()), 201);
    }

    public function update(Request $request, Client $client, ClientFolder $folder)
    {
        return $this->save($request, $client, $folder);
    }

    public function destroy(Client $client, ClientFolder $folder)
    {
        Gate::authorize('clients.manage');

        $folder->delete();
        $client->log("Pasta removida: {$folder->name}.");

        return response()->noContent();
    }

    private function save(Request $request, Client $client, ClientFolder $folder): array
    {
        Gate::authorize('clients.manage');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('client_folders', 'name')->where('client_id', $client->id)->ignore($folder->id)],
            // Somente https: o endereço vira um link clicável.
            'url' => ['required', 'string', 'max:500', 'url:https'],
        ], ['url.url' => 'Cole o link completo, começando com https://']);

        $new = ! $folder->exists;
        $folder->fill($data)->save();
        $client->log(($new ? 'Pasta adicionada: ' : 'Pasta atualizada: ').$folder->name.'.');

        return $folder->only('id', 'name', 'url');
    }
}
