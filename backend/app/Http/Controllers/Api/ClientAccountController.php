<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientAccount;
use App\Support\ClientOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Cadastro manual de contas do cliente. Senhas não são armazenadas; integrações via OAuth virão nas V0.6/0.7. */
class ClientAccountController extends Controller
{
    public function store(Request $request, Client $client)
    {
        Gate::authorize('clients.manage');

        $account = $client->accounts()->create($request->validate([
            'platform' => ['required', Rule::in(array_keys(ClientOptions::PLATFORMS))],
            'name' => ['required', 'string', 'max:120'],
            'identifier' => ['nullable', 'string', 'max:120'],
            // Só http/https: impede links "javascript:".
            'url' => ['nullable', 'string', 'max:255', 'url:http,https'],
        ]));
        $client->log('Conta vinculada: '.ClientOptions::PLATFORMS[$account->platform]." ({$account->name}).");

        return response()->json($account->only('id', 'platform', 'name', 'identifier', 'url'), 201);
    }

    public function destroy(Client $client, ClientAccount $account)
    {
        Gate::authorize('clients.manage');

        $account->delete();
        $client->log("Conta desvinculada: {$account->name}.");

        return response()->noContent();
    }
}
