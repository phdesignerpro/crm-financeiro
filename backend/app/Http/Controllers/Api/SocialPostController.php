<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Membership;
use App\Models\SocialAsset;
use App\Models\SocialPost;
use App\Services\Audit;
use App\Services\Meta\Publisher;
use App\Services\SocialFlow;
use App\Support\CurrentOrganization;
use App\Support\SocialOptions;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SocialPostController extends Controller
{
    private const LIMIT = 500;

    public function __construct(private SocialFlow $flow) {}

    /** Lido a cada uso: a instância do controlador pode sobreviver a mais de uma requisição. */
    private function context(): CurrentOrganization
    {
        return app(CurrentOrganization::class);
    }

    public function options()
    {
        Gate::authorize('social.view');

        return [
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'members' => Membership::with('user')->where('is_active', true)->get()->map(fn ($m) => ['id' => $m->id, 'name' => $m->user->name])->sortBy('name')->values(),
        ];
    }

    public function index(Request $request)
    {
        Gate::authorize('social.view');

        $filters = $request->validate([
            'client_id' => ['nullable', 'integer'],
            'status' => ['nullable', Rule::in(array_keys(SocialOptions::STATUSES))],
            'month' => ['nullable', 'date_format:Y-m'],
        ]);
        $zone = $this->context()->get()->timezone;

        $query = SocialPost::with(['client', 'assignee.user', 'assets'])
            ->when($filters['client_id'] ?? null, fn ($q, $id) => $q->where('client_id', $id))
            ->when($filters['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            // Mês no fuso da agência; na lista sem mês, aparecem todos.
            ->when($filters['month'] ?? null, function ($q, $month) use ($zone) {
                $start = CarbonImmutable::parse("{$month}-01", $zone);
                $q->whereBetween('scheduled_at', [$start->utc(), $start->endOfMonth()->utc()]);
            });
        $total = (clone $query)->count();

        return [
            'total' => $total,
            'posts' => $query->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->orderByDesc('id')->limit(self::LIMIT)->get()->map(fn ($p) => $this->card($p)),
        ];
    }

    public function store(Request $request)
    {
        Gate::authorize('social.manage');

        [$data, $assets] = $this->validated($request);

        $post = DB::transaction(function () use ($data, $assets) {
            $post = new SocialPost($data);
            $post->created_by = auth()->id();
            $post->save();
            $post->assets()->sync($assets);
            $post->log('Conteúdo criado.');

            return $post;
        });

        return response()->json($this->present($post), 201);
    }

    public function show(SocialPost $post)
    {
        Gate::authorize('social.view');

        return $this->present($post);
    }

    public function update(Request $request, SocialPost $post)
    {
        Gate::authorize('social.manage');
        abort_if($post->status === 'published', 422, 'Conteúdo publicado não pode ser editado. Mude a situação primeiro.');

        $this->guardPublishing($post);

        [$data, $assets] = $this->validated($request, $post);

        DB::transaction(function () use ($post, $data, $assets) {
            $post->fill($data);
            // Mudou o que o cliente viu: a aprovação deixa de valer. Só a data pode mudar.
            $content = $post->isDirty(['caption', 'format', 'platforms', 'media_url', 'client_id']);
            $dirty = $post->isDirty();
            $post->save();
            $synced = $post->assets()->sync($assets);
            $content = $content || $synced['attached'] || $synced['detached'] || $synced['updated'];

            if ($dirty || $content) {
                $post->log('Conteúdo editado.');
            }

            if ($content && in_array($post->status, ['client', 'approved', 'scheduled'], true)) {
                $post->log('O conteúdo mudou: precisa de nova aprovação.');
                $this->flow->setStatus($post, 'review');
            }
        });

        return $this->present($post->refresh());
    }

    public function status(Request $request, SocialPost $post)
    {
        Gate::authorize('social.manage');

        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(SocialOptions::STATUSES))],
            'published_url' => ['nullable', 'url:https', 'max:500'],
        ]);

        $this->guardPublishing($post);

        if ($data['status'] === 'scheduled' && ! $post->scheduled_at) {
            throw ValidationException::withMessages(['status' => 'Defina data e hora antes de agendar.']);
        }

        if (array_key_exists('published_url', $data) && $data['status'] === 'published') {
            $post->published_url = $data['published_url'];
        }

        $this->flow->setStatus($post, $data['status']);
        $post->save();

        return $this->present($post);
    }

    /** Agenda a publicação automática de um conteúdo já aprovado; também serve para tentar de novo. */
    public function schedule(SocialPost $post, Publisher $publisher)
    {
        Gate::authorize('social.manage');
        $this->guardPublishing($post);
        abort_unless(in_array($post->status, ['approved', 'scheduled'], true) && $post->approved_at, 422, 'Só conteúdo aprovado pode ser publicado automaticamente.');
        abort_if($problem = $publisher->problem($post->load('assets')), 422, $problem);
        abort_if($post->scheduled_at->lt(now()->subMinutes(5)), 422, 'A data já passou. Ajuste para agora ou depois.');

        $done = $post->publications()->where('status', 'done')->pluck('platform')->all();
        abort_if(array_diff(array_intersect($post->platforms, Publisher::PLATFORMS), $done) === [], 422, 'Este conteúdo já foi publicado nessas redes. Duplique-o para publicar de novo.');

        DB::transaction(function () use ($post) {
            $post->publications()->where('status', 'failed')->delete();
            foreach (array_intersect($post->platforms, Publisher::PLATFORMS) as $platform) {
                $post->publications()->firstOrCreate(['platform' => $platform]);
            }
            $post->forceFill(['auto_publish' => true])->save();
            $this->flow->setStatus($post, 'scheduled');
            $post->log('Publicação automática agendada.');
        });

        return $this->present($post);
    }

    public function unschedule(SocialPost $post)
    {
        Gate::authorize('social.manage');
        $this->guardPublishing($post);
        abort_unless($post->auto_publish, 422, 'Este conteúdo não tem publicação automática.');

        $this->flow->setStatus($post, 'approved', auth()->user()->name);

        return $this->present($post);
    }

    /** Apaga o post no Instagram e no Facebook. Não tem volta. */
    public function unpublish(SocialPost $post, Publisher $publisher)
    {
        Gate::authorize('social.manage');
        $this->guardPublishing($post);
        abort_unless($post->publications()->where('status', 'done')->whereNotNull('external_id')->exists(), 422, 'Não há publicação feita por este sistema para apagar.');

        $errors = $publisher->remove($post);
        Audit::record('social.unpublished', $post, ['conteudo' => $post->title, 'erros' => count($errors)]);
        abort_if($errors !== [], 422, implode(' | ', $errors));

        return $this->present($post->refresh());
    }

    /** Durante o envio à Meta, nada muda. */
    private function guardPublishing(SocialPost $post): void
    {
        abort_if($post->publications()->whereIn('status', ['publishing', 'processing'])->exists(), 422, 'Publicação em andamento. Aguarde alguns minutos.');
    }

    public function comment(Request $request, SocialPost $post)
    {
        Gate::authorize('social.manage');

        $body = $request->validate(['body' => ['required', 'string', 'max:2000']])['body'];
        $post->log($body, 'comment');
        $this->flow->notify($post, "{$request->user()->name} comentou em: {$post->title}");

        return response()->noContent();
    }

    public function destroy(SocialPost $post)
    {
        Gate::authorize('social.manage');
        $this->guardPublishing($post);

        $post->delete();
        Audit::record('social.deleted', $post, ['conteudo' => $post->title]);

        return response()->noContent();
    }

    private function validated(Request $request, ?SocialPost $post = null): array
    {
        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            'title' => ['required', 'string', 'max:160'],
            'caption' => ['nullable', 'string', 'max:5000'],
            'platforms' => ['required', 'array', 'min:1'],
            'platforms.*' => ['distinct', Rule::in(array_keys(SocialOptions::PLATFORMS))],
            'format' => ['required', Rule::in(array_keys(SocialOptions::FORMATS))],
            'scheduled_at' => ['nullable', 'date_format:Y-m-d\TH:i'],
            'media_url' => ['nullable', 'url:https', 'max:500'],
            'assignee_id' => ['nullable', 'integer'],
            'asset_ids' => ['present', 'array', 'max:10'],
            'asset_ids.*' => ['integer', 'distinct'],
        ]);

        Client::findOrFail($data['client_id']);

        if (! empty($data['assignee_id']) && ! Membership::whereKey($data['assignee_id'])->exists()) {
            throw ValidationException::withMessages(['assignee_id' => 'Responsável inválido.']);
        }

        // Só arquivos do mesmo cliente: evita mostrar a um cliente a arte de outro.
        if (SocialAsset::where('client_id', $data['client_id'])->whereIn('id', $data['asset_ids'])->count() !== count($data['asset_ids'])) {
            throw ValidationException::withMessages(['asset_ids' => 'Use apenas arquivos deste cliente.']);
        }

        $assets = [];
        foreach (array_values($data['asset_ids']) as $position => $id) {
            $assets[$id] = ['position' => $position];
        }
        unset($data['asset_ids']);

        if (! empty($data['scheduled_at'])) {
            $data['scheduled_at'] = CarbonImmutable::parse($data['scheduled_at'], $this->context()->get()->timezone)->utc();
        }

        return [$data, $assets];
    }

    private function local(SocialPost $post): ?string
    {
        return $post->scheduled_at?->timezone($this->context()->get()->timezone)->format('Y-m-d\TH:i');
    }

    private function card(SocialPost $p): array
    {
        $cover = $p->assets->first(fn ($a) => str_starts_with($a->mime, 'image/'));

        return $p->only('id', 'title', 'status', 'format', 'platforms', 'client_id') + [
            'client' => $p->client->trade_name,
            'assignee' => $p->assignee?->user->name,
            'scheduled_at' => $this->local($p),
            'late' => $p->scheduled_at !== null && $p->status !== 'published' && $p->scheduled_at->isPast(),
            'cover' => $cover ? "/api/social/assets/{$cover->id}/file" : null,
        ];
    }

    private function present(SocialPost $post): array
    {
        $post->load(['client', 'assignee.user', 'assets', 'events', 'publications']);
        $publisher = app(Publisher::class);

        return $this->card($post) + $post->only('caption', 'media_url', 'published_url', 'assignee_id', 'approved_by') + [
            'approved_at' => $post->approved_at?->toIso8601String(),
            'auto_publish' => $post->auto_publish,
            // null = pode agendar a publicação automática.
            'auto_problem' => $publisher->problem($post),
            'publications' => $post->publications->map->only('platform', 'status', 'error', 'permalink')->values(),
            'assets' => $post->assets->map(fn ($a) => SocialAssetController::present($a))->values(),
            'events' => $post->events->sortByDesc('id')->values()->map(fn ($e) => $e->only('id', 'type', 'body', 'author') + ['created_at' => $e->created_at->toIso8601String()]),
        ];
    }
}
