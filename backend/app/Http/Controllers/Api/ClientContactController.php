<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientContact;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class ClientContactController extends Controller
{
    public function store(Request $request, Client $client)
    {
        return response()->json($this->save($request, $client, $client->contacts()->make()), 201);
    }

    public function update(Request $request, Client $client, ClientContact $contact)
    {
        return $this->save($request, $client, $contact);
    }

    public function destroy(Client $client, ClientContact $contact)
    {
        Gate::authorize('clients.manage');

        $contact->delete();
        $client->log("Contato removido: {$contact->name}.");

        return response()->noContent();
    }

    private function save(Request $request, Client $client, ClientContact $contact): array
    {
        Gate::authorize('clients.manage');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'role' => ['nullable', 'string', 'max:80'],
            'email' => ['nullable', 'email', 'max:191'],
            'phone' => ['nullable', 'string', 'max:32', 'regex:/^[0-9+()\-\s]+$/'],
            'is_primary' => ['boolean'],
        ]);

        DB::transaction(function () use ($client, $contact, $data) {
            if (! empty($data['is_primary'])) {
                $client->contacts()->update(['is_primary' => false]);
            }

            $new = ! $contact->exists;
            $contact->fill($data)->save();
            $client->log(($new ? 'Contato adicionado: ' : 'Contato atualizado: ').$contact->name.'.');
        });

        return $contact->only('id', 'name', 'role', 'email', 'phone', 'is_primary');
    }
}
