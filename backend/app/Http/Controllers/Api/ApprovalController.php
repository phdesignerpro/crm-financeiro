<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\SocialApprovalLink;
use App\Models\SocialAsset;
use App\Models\SocialPost;
use App\Services\SocialFlow;
use App\Support\CurrentOrganization;
use App\Support\SocialOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\Rule;

/** Acesso público do cliente, sem login: tudo é limitado ao cliente do link. */
class ApprovalController extends Controller
{
    /** Lido a cada uso: a instância do controlador pode sobreviver a mais de uma requisição. */
    private function context(): CurrentOrganization
    {
        return app(CurrentOrganization::class);
    }

    public function show(Request $request)
    {
        $link = $this->link($request);
        $organization = $this->context()->get();

        $posts = SocialPost::with(['assets', 'events'])->where('client_id', $link->client_id)->whereIn('status', SocialOptions::CLIENT_VISIBLE)
            ->orderByRaw("status != 'client'")->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->limit(100)->get();

        return [
            'agency' => $organization->name,
            'color' => $organization->primary_color,
            'client' => Client::findOrFail($link->client_id)->trade_name,
            'posts' => $posts->map(fn (SocialPost $p) => $p->only('id', 'title', 'caption', 'format', 'platforms', 'status', 'media_url') + [
                'scheduled_at' => $p->scheduled_at?->timezone($organization->timezone)->format('Y-m-d\TH:i'),
                'assets' => $p->assets->map(fn ($a) => [
                    'id' => $a->id, 'name' => $a->name, 'mime' => $a->mime,
                    'url' => URL::temporarySignedRoute('approval.asset', now()->addHours(2), ['link' => $link->id, 'asset' => $a->id], absolute: false),
                ])->values(),
                // Somente o que o próprio cliente escreveu; comentários internos nunca saem daqui.
                'feedback' => $p->events->where('type', 'client')->sortByDesc('id')->values()->map(fn ($e) => $e->only('author', 'body')),
            ]),
        ];
    }

    public function decide(Request $request, SocialFlow $flow)
    {
        $link = $this->link($request);
        $data = $request->validate([
            'post_id' => ['required', 'integer'],
            'decision' => ['required', Rule::in(['approve', 'changes'])],
            'name' => ['required', 'string', 'max:100'],
            'comment' => ['nullable', 'required_if:decision,changes', 'string', 'max:2000'],
        ]);

        DB::transaction(function () use ($link, $data, $flow) {
            $post = SocialPost::where('client_id', $link->client_id)->whereKey($data['post_id'])->lockForUpdate()->firstOrFail();
            abort_unless($post->status === 'client', 422, 'Este conteúdo não está mais aguardando sua aprovação. Atualize a página.');

            $author = $data['name'].' (cliente)';
            $approved = $data['decision'] === 'approve';

            if (! empty($data['comment'])) {
                $post->log($data['comment'], 'client', $author);
            }

            $flow->setStatus($post, $approved ? 'approved' : 'changes', $author);
            $flow->notify($post, ($approved ? 'Cliente aprovou: ' : 'Cliente pediu ajustes: ').$post->title);
        });

        return response()->noContent();
    }

    public function asset(Request $request, int $link, int $asset)
    {
        $record = SocialApprovalLink::withoutGlobalScope('organization')->with('organization')->findOrFail($link);
        abort_unless($record->isActive(), 404);
        $this->context()->set($record->organization);

        // O arquivo precisa estar em um conteúdo visível deste cliente.
        $visible = SocialPost::where('client_id', $record->client_id)->whereIn('status', SocialOptions::CLIENT_VISIBLE)
            ->whereHas('assets', fn ($q) => $q->where('social_assets.id', $asset))->exists();
        abort_unless($visible, 404);

        return SocialAssetController::send(SocialAsset::findOrFail($asset));
    }

    private function link(Request $request): SocialApprovalLink
    {
        $token = $request->validate(['token' => ['required', 'string', 'max:100']])['token'];
        $link = SocialApprovalLink::withoutGlobalScope('organization')->with('organization')->where('token_hash', hash('sha256', $token))->first();
        abort_unless($link?->isActive(), 404, 'Link inválido ou expirado. Peça um novo à agência.');

        $this->context()->set($link->organization);
        abort_unless(Client::whereKey($link->client_id)->exists(), 404, 'Link inválido ou expirado. Peça um novo à agência.');

        return $link;
    }
}
