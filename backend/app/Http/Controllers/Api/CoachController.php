<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\AdCampaign;
use App\Models\AdMetric;
use App\Models\AdNote;
use App\Models\AiAnalysis;
use App\Services\Ai\AiException;
use App\Services\Ai\Intelligence;
use App\Services\Google\AccountDetails as GoogleDetails;
use App\Services\Google\GoogleException;
use App\Services\LandingPage;
use App\Services\Meta\AccountDetails as MetaDetails;
use App\Services\Meta\MetaException;
use App\Services\TrafficReport;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/** "Gestor IA": análise detalhada de uma conta de anúncios. */
class CoachController extends Controller
{
    public function show(AdAccount $account)
    {
        Gate::authorize('traffic.view');

        return ['analyses' => AiAnalysis::with('user')->where('ad_account_id', $account->id)->where('status', 'done')->latest('id')->limit(5)->get()->map(fn ($a) => $this->present($a))];
    }

    public function store(Request $request, AdAccount $account, Intelligence $intelligence, TrafficReport $report, LandingPage $landing)
    {
        Gate::authorize('traffic.view');
        Gate::authorize('ai.use');
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from', 'before:2100-01-01'],
            'notes' => ['nullable', 'string', 'max:1500'],
            'page' => ['nullable', 'url:http,https', 'max:500'],
        ]);
        abort_unless($account->external_id, 422, 'Vincule esta conta à plataforma nas Integrações: a análise precisa dos detalhes das campanhas.');
        [$from, $to] = [CarbonImmutable::parse($data['from']), CarbonImmutable::parse($data['to'])];
        @set_time_limit(300);

        try {
            $details = app($account->platform === 'google' ? GoogleDetails::class : MetaDetails::class)->collect($account, $from, $to);
        } catch (GoogleException|MetaException $e) {
            abort(422, $e->getMessage());
        }

        $pages = array_slice(array_values(array_unique(array_filter([$data['page'] ?? null, ...$details['paginas']]))), 0, 3);
        $rows = AdMetric::whereBetween('date', [$data['from'], $data['to']])->whereIn('campaign_id', AdCampaign::where('account_id', $account->id)->pluck('id'))->get();
        $payload = [
            'plataforma' => $account->platform === 'google' ? 'Google Ads' : 'Meta Ads',
            'periodo' => [$data['from'], $data['to']],
            'meta_de_custo_por_lead' => $account->target_cpl,
            'totais_importados' => $rows->isEmpty() ? null : $report->metrics($rows),
            'observacoes' => $data['notes'] ?? null,
            'otimizacoes_registradas' => AdNote::where('account_id', $account->id)->latest('date')->limit(20)->get()->map(fn ($n) => $n->date->toDateString().': '.$n->body),
            'detalhes' => self::mask($details['dados']),
            'paginas_de_destino' => array_map(fn ($url) => $landing->summary($url), $pages),
            'consultas_indisponiveis' => $details['indisponivel'],
        ];

        try {
            $analysis = $intelligence->coach($payload, $request->user()->id, ['ad_account_id' => $account->id, 'period_from' => $data['from'], 'period_to' => $data['to']]);
        } catch (AiException $e) {
            abort(422, $e->getMessage());
        }

        return $this->present($analysis) + ['unavailable' => $details['indisponivel']];
    }

    /** Quem pesquisa às vezes digita e-mail ou telefone: isso não vai para a IA. */
    private static function mask(array $data): array
    {
        array_walk_recursive($data, function (&$value) {
            if (is_string($value) && ! str_starts_with($value, 'http')) {
                $value = preg_replace(['/[^\s@]+@[^\s@]+\.[a-z]{2,}/i', '/\d[\d\s().-]{7,}\d/'], ['[e-mail]', '[número]'], $value);
            }
        });

        return $data;
    }

    private function present(AiAnalysis $a): array
    {
        return [
            'id' => $a->id, 'result' => $a->result, 'model' => $a->model, 'user' => $a->user?->name, 'created_at' => $a->created_at,
            'from' => substr((string) $a->period_from, 0, 10), 'to' => substr((string) $a->period_to, 0, 10),
        ];
    }
}
