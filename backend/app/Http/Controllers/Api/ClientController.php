<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Membership;
use App\Rules\CpfCnpj;
use App\Services\Audit;
use App\Support\ClientOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ClientController extends Controller
{
    public function index(Request $request)
    {
        Gate::authorize('clients.view');

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(array_keys(ClientOptions::STATUSES))],
        ]);

        return Client::query()
            ->when($filters['status'] ?? null, fn ($query, $status) => $query->where('status', $status))
            ->when($filters['search'] ?? null, function ($query, $search) {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $document = '%'.addcslashes(CpfCnpj::normalize($search) ?? $search, '%_\\').'%';
                $query->where(fn ($q) => $q->where('trade_name', 'like', $like)
                    ->orWhere('legal_name', 'like', $like)->orWhere('document', 'like', $document));
            })
            ->with(['services' => fn ($q) => $q->where('status', 'active')->with('service')])
            ->orderBy('trade_name')
            ->paginate(24)
            ->through(fn (Client $c) => $c->only('id', 'trade_name', 'segment', 'status') + [
                'start_date' => $c->start_date?->toDateString(),
                'renewal_date' => $c->renewal_date?->toDateString(),
                'services' => $c->services->map(fn ($s) => $s->service?->name)->filter()->unique()->values(),
            ] + (Gate::allows('clients.financial') ? ['monthly' => number_format((float) $c->services->where('billing', 'monthly')->sum('amount'), 2, '.', '')] : []));
    }

    /** Membros que podem ser responsáveis (quem edita clientes não precisa da permissão de usuários). */
    public function assignees()
    {
        Gate::authorize('clients.manage');

        return Membership::with('user')->where('is_active', true)->get()
            ->map(fn (Membership $m) => ['id' => $m->id, 'name' => $m->user->name])
            ->sortBy('name')->values();
    }

    public function store(Request $request)
    {
        Gate::authorize('clients.manage');

        [$data, $responsibles] = $this->validated($request);

        $client = DB::transaction(function () use ($data, $responsibles) {
            $client = Client::create($data);
            $client->responsibles()->sync($responsibles ?? []);
            $client->log('Cliente cadastrado.');

            return $client;
        });

        Audit::record('client.created', $client, ['cliente' => $client->trade_name]);

        return response()->json($this->present($client), 201);
    }

    public function show(Client $client)
    {
        Gate::authorize('clients.view');

        return $this->present($client);
    }

    public function update(Request $request, Client $client)
    {
        Gate::authorize('clients.manage');

        [$data, $responsibles] = $this->validated($request, $client);

        DB::transaction(function () use ($client, $data, $responsibles) {
            $previous = $client->status;
            $client->fill($data);
            $dirty = $client->isDirty();
            $client->save();

            if ($previous !== $client->status) {
                $client->log('Status alterado de "'.ClientOptions::STATUSES[$previous].'" para "'.ClientOptions::STATUSES[$client->status].'".');
            } elseif ($dirty) {
                $client->log('Dados do cadastro atualizados.');
            }

            if ($responsibles !== null) {
                $changes = $client->responsibles()->sync($responsibles);
                if ($changes['attached'] || $changes['detached']) {
                    $client->log('Responsáveis internos atualizados.');
                }
            }
        });

        Audit::record('client.updated', $client, ['cliente' => $client->trade_name]);

        return $this->present($client);
    }

    public function destroy(Client $client)
    {
        Gate::authorize('clients.manage');

        // Exclusão lógica: nada é apagado do banco nem do disco.
        $client->delete();
        Audit::record('client.deleted', $client, ['cliente' => $client->trade_name]);

        return response()->noContent();
    }

    private function validated(Request $request, ?Client $client = null): array
    {
        if ($request->has('document')) {
            $request->merge(['document' => CpfCnpj::normalize($request->input('document'))]);
        }

        $data = $request->validate([
            'trade_name' => ['required', 'string', 'max:160'],
            'legal_name' => ['nullable', 'string', 'max:160'],
            'document' => ['nullable', 'string', new CpfCnpj],
            'segment' => ['nullable', 'string', 'max:120'],
            'status' => ['required', Rule::in(array_keys(ClientOptions::STATUSES))],
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'renewal_date' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'responsible_ids' => ['sometimes', 'array', 'max:20'],
            'responsible_ids.*' => ['integer', 'distinct'],
        ]);

        if (! empty($data['document']) && Client::where('document', $data['document'])->when($client, fn ($q) => $q->whereKeyNot($client->id))->exists()) {
            throw ValidationException::withMessages(['document' => 'Já existe um cliente com este CPF/CNPJ.']);
        }

        $responsibles = null;

        if (array_key_exists('responsible_ids', $data)) {
            // A consulta passa pelo escopo da organização: ids de outra agência não são aceitos.
            $responsibles = Membership::whereIn('id', $data['responsible_ids'])->pluck('id')->all();

            if (count($responsibles) !== count($data['responsible_ids'])) {
                throw ValidationException::withMessages(['responsible_ids' => 'Responsável inválido.']);
            }

            unset($data['responsible_ids']);
        }

        return [$data, $responsibles];
    }

    private function present(Client $client): array
    {
        $client->load(['contacts', 'accounts', 'responsibles.user']);

        return $client->only('id', 'trade_name', 'legal_name', 'document', 'segment', 'status', 'notes') + [
            'start_date' => $client->start_date?->toDateString(),
            'renewal_date' => $client->renewal_date?->toDateString(),
            'responsibles' => $client->responsibles->map(fn (Membership $m) => ['id' => $m->id, 'name' => $m->user->name])->values(),
            'contacts' => $client->contacts->sortByDesc('is_primary')->values()
                ->map->only('id', 'name', 'role', 'email', 'phone', 'is_primary'),
            'accounts' => $client->accounts->map->only('id', 'platform', 'name', 'identifier', 'url')->values(),
        ];
    }
}
