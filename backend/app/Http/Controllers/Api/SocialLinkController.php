<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\SocialApprovalLink;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

class SocialLinkController extends Controller
{
    public function index(Request $request)
    {
        Gate::authorize('social.view');

        $client = $request->validate(['client_id' => ['required', 'integer']])['client_id'];

        return SocialApprovalLink::where('client_id', $client)->whereNull('revoked_at')->where('expires_at', '>', now())->latest('id')->get()
            ->map(fn ($l) => ['id' => $l->id, 'created_at' => $l->created_at->toIso8601String(), 'expires_at' => $l->expires_at->toIso8601String()]);
    }

    public function store(Request $request)
    {
        Gate::authorize('social.manage');

        $data = $request->validate(['client_id' => ['required', 'integer'], 'days' => ['required', 'integer', 'min:1', 'max:90']]);
        $client = Client::findOrFail($data['client_id']);
        $token = Str::random(48);

        $link = new SocialApprovalLink(['client_id' => $client->id, 'expires_at' => now()->addDays((int) $data['days']), 'created_by' => $request->user()->id]);
        $link->forceFill(['token_hash' => hash('sha256', $token)])->save();
        Audit::record('social.link_created', $client, ['cliente' => $client->trade_name, 'dias' => $data['days']]);

        // O código vai depois do # para não aparecer em logs de acesso. Mostrado só agora.
        return response()->json(['url' => rtrim((string) config('app.url'), '/')."/aprovar#{$token}"], 201);
    }

    public function destroy(SocialApprovalLink $link)
    {
        Gate::authorize('social.manage');

        $link->update(['revoked_at' => now()]);
        Audit::record('social.link_revoked', $link);

        return response()->noContent();
    }
}
