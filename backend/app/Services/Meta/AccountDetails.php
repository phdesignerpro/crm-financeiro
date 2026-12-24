<?php

namespace App\Services\Meta;

use App\Models\AdAccount;
use App\Models\MetaSetting;
use Carbon\CarbonImmutable;

/** Criativos, públicos e posicionamentos para a análise: consultados na hora e não guardados. */
class AccountDetails
{
    public function __construct(private Graph $graph) {}

    /** @return array{dados: array, indisponivel: list<string>, paginas: list<string>} */
    public function collect(AdAccount $account, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $settings = MetaSetting::first();
        $id = preg_replace('/^act_/', '', (string) $account->external_id);
        if (! $settings || ! ctype_digit($id)) {
            throw new MetaException('Conecte a Meta e vincule esta conta nas Integrações.');
        }
        $range = json_encode(['since' => $from->toDateString(), 'until' => $to->toDateString()]);
        $metrics = 'spend,impressions,reach,frequency,inline_link_clicks,inline_link_click_ctr,cpm,actions';
        $queries = [
            'resultado_por_anuncio' => ['insights', ['level' => 'ad', 'time_range' => $range, 'fields' => "campaign_name,adset_name,ad_name,{$metrics}", 'sort' => 'spend_descending', 'limit' => 40]],
            'por_posicionamento' => ['insights', ['level' => 'account', 'time_range' => $range, 'breakdowns' => 'publisher_platform,platform_position', 'fields' => $metrics, 'limit' => 40]],
            'por_idade_e_genero' => ['insights', ['level' => 'account', 'time_range' => $range, 'breakdowns' => 'age,gender', 'fields' => $metrics, 'limit' => 40]],
            'criativos' => ['ads', ['fields' => 'name,effective_status,creative{title,body,call_to_action_type,object_type,link_url,object_story_spec}', 'effective_status' => json_encode(['ACTIVE', 'PAUSED']), 'limit' => 30]],
            'conjuntos' => ['adsets', ['fields' => 'name,effective_status,optimization_goal,daily_budget,targeting', 'effective_status' => json_encode(['ACTIVE', 'PAUSED']), 'limit' => 30]],
        ];

        $data = [];
        $missing = [];
        $failure = null;
        foreach ($queries as $name => [$edge, $params]) {
            try {
                // Só a primeira página: o que mais pesa já vem nela.
                $data[$name] = $this->graph->get("act_{$id}/{$edge}", $settings->token, $settings->app_secret, $params)['data'] ?? [];
            } catch (MetaException $e) {
                $missing[] = "{$name}: {$e->getMessage()}";
                $failure = $e;
            }
        }
        if (! $data && $failure) {
            throw $failure;
        }
        $pages = [];
        foreach ($data['criativos'] ?? [] as $ad) {
            $story = $ad['creative']['object_story_spec'] ?? [];
            $pages[] = $ad['creative']['link_url'] ?? $story['link_data']['link'] ?? $story['video_data']['call_to_action']['value']['link'] ?? null;
        }

        return ['dados' => $data, 'indisponivel' => $missing, 'paginas' => array_values(array_unique(array_filter($pages)))];
    }
}
