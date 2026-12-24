<?php

namespace App\Services\Google;

use App\Models\AdAccount;
use App\Models\GoogleSetting;
use Carbon\CarbonImmutable;

/** Detalhes da conta para a análise: consultados na hora e não guardados. */
class AccountDetails
{
    public function __construct(private GoogleAds $google) {}

    /** @return array{dados: array, indisponivel: list<string>, paginas: list<string>} */
    public function collect(AdAccount $account, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $settings = GoogleSetting::first();
        $id = str_replace('-', '', (string) $account->external_id);
        if (! $settings?->refresh_token || ! ctype_digit($id)) {
            throw new GoogleException('Conecte o Google Ads e vincule esta conta nas Integrações.');
        }
        $data = [];
        $missing = [];
        $failure = null;

        foreach (self::queries("segments.date BETWEEN '{$from->toDateString()}' AND '{$to->toDateString()}'") as $name => $query) {
            try {
                $data[$name] = array_map(fn ($row) => self::flatten($row), $this->google->search($settings, $id, $account->login_id, $query));
            } catch (GoogleException $e) {
                // Uma consulta recusada não impede o resto da análise.
                $missing[] = "{$name}: {$e->getMessage()}";
                $failure = $e;
            }
        }
        if (! $data && $failure) {
            throw $failure;
        }
        $pages = collect($data['anuncios'] ?? [])->flatMap(fn ($ad) => $ad['adGroupAd.ad.finalUrls'] ?? [])->unique()->values()->all();

        return ['dados' => $data, 'indisponivel' => $missing, 'paginas' => $pages];
    }

    /** @return array<string, string> */
    public static function queries(string $period): array
    {
        return [
            'campanhas' => "SELECT campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign_budget.amount_micros, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM campaign WHERE {$period} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 30",
            'palavras_chave' => "SELECT campaign.name, ad_group.name, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, ad_group_criterion.quality_info.search_predicted_ctr, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM keyword_view WHERE {$period} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 60",
            'termos_pesquisados' => "SELECT campaign.name, ad_group.name, search_term_view.search_term, search_term_view.status, metrics.cost_micros, metrics.clicks, metrics.conversions FROM search_term_view WHERE {$period} ORDER BY metrics.cost_micros DESC LIMIT 100",
            'palavras_negativas' => "SELECT campaign.name, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.negative = TRUE AND campaign_criterion.type = 'KEYWORD' AND campaign.status = 'ENABLED' LIMIT 200",
            'anuncios' => "SELECT campaign.name, ad_group.name, ad_group_ad.status, ad_group_ad.ad_strength, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM ad_group_ad WHERE {$period} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 25",
            'dispositivos' => "SELECT campaign.name, segments.device, metrics.cost_micros, metrics.clicks, metrics.conversions FROM campaign WHERE {$period} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 60",
            'acoes_de_conversao' => "SELECT conversion_action.name, conversion_action.category, conversion_action.type, conversion_action.primary_for_goal FROM conversion_action WHERE conversion_action.status = 'ENABLED' LIMIT 50",
        ];
    }

    /** "campaign.name" => valor; custos em reais; textos dos anúncios sem os metadados. */
    private static function flatten(array $row, string $prefix = ''): array
    {
        $flat = [];
        foreach ($row as $key => $value) {
            if ($key === 'resourceName') {
                continue;
            }
            $path = $prefix.$key;
            if (in_array($key, ['headlines', 'descriptions'], true)) {
                $flat[$path] = array_column($value, 'text');
            } elseif (is_array($value) && ! array_is_list($value)) {
                $flat += self::flatten($value, $path.'.');
            } elseif (str_ends_with($key, 'Micros')) {
                $flat[substr($path, 0, -6).'_reais'] = round($value / 1_000_000, 2);
            } else {
                $flat[$path] = $value;
            }
        }

        return $flat;
    }
}
