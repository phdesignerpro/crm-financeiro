<?php

namespace App\Services\Meta;

use App\Models\AdAccount;
use App\Models\MetaSetting;
use App\Models\Organization;
use App\Services\AdImporter;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;

class AdSync
{
    /** O que conta como lead em cada conta. */
    public const LEAD_EVENTS = [
        'form' => ['label' => 'Cadastros (leads)', 'actions' => ['lead']],
        'message' => ['label' => 'Conversas iniciadas (WhatsApp/Direct)', 'actions' => ['onsite_conversion.messaging_conversation_started_7d']],
        'both' => ['label' => 'Cadastros + conversas', 'actions' => ['lead', 'onsite_conversion.messaging_conversation_started_7d']],
    ];

    public function __construct(private Graph $graph, private AdImporter $importer) {}

    /**
     * Sem datas, traz os últimos 7 dias. Períodos longos são buscados em blocos de 90 dias.
     *
     * @return int linhas gravadas
     */
    public function account(AdAccount $account, ?CarbonImmutable $from = null, ?CarbonImmutable $to = null): int
    {
        $to ??= CarbonImmutable::now(app(CurrentOrganization::class)->get()->timezone)->startOfDay();
        $from ??= $to->subDays(6);
        $total = 0;

        try {
            for ($start = $from; $start->lte($to); $start = $start->addDays(90)) {
                $rows = $this->fetch($account, $start, $to->min($start->addDays(89)));
                $this->importer->save($account, $rows);
                $total += count($rows);
            }
        } catch (MetaException $e) {
            // synced_at também no erro, para o cron não insistir a cada hora.
            $account->forceFill(['synced_at' => now(), 'sync_error' => $e->getMessage()])->save();

            throw $e;
        }
        $account->forceFill(['synced_at' => now(), 'sync_error' => null])->save();

        return $total;
    }

    private function fetch(AdAccount $account, CarbonImmutable $since, CarbonImmutable $until): array
    {
        $settings = MetaSetting::first() ?? throw new MetaException('Configure a integração com a Meta primeiro.');
        $id = preg_replace('/^act_/', '', (string) $account->external_id);
        if ($account->platform !== 'meta' || ! ctype_digit($id)) {
            throw new MetaException('Vincule esta conta a uma conta de anúncios da Meta.');
        }

        $insights = $this->graph->all("act_{$id}/insights", $settings->token, $settings->app_secret, [
            'level' => 'campaign',
            'time_increment' => 1,
            'time_range' => json_encode(['since' => $since->toDateString(), 'until' => $until->toDateString()]),
            'fields' => 'campaign_id,campaign_name,account_currency,spend,impressions,inline_link_clicks,actions,action_values',
            'limit' => 500,
        ], 40);

        $leadActions = self::LEAD_EVENTS[$account->lead_event]['actions'];

        return array_map(function (array $row) use ($leadActions) {
            if (($row['account_currency'] ?? 'BRL') !== 'BRL') {
                throw new MetaException('A conta não está em reais (BRL): os valores não foram importados.');
            }
            $actions = collect($row['actions'] ?? [])->pluck('value', 'action_type');
            $values = collect($row['action_values'] ?? [])->pluck('value', 'action_type');

            return [
                'date' => $row['date_start'],
                'campaign' => mb_substr($row['campaign_name'], 0, 191),
                'external_id' => (string) $row['campaign_id'],
                'spend' => (float) ($row['spend'] ?? 0),
                'impressions' => (int) ($row['impressions'] ?? 0),
                'clicks' => (int) ($row['inline_link_clicks'] ?? 0),
                'leads' => array_sum(array_map(fn ($type) => (float) ($actions[$type] ?? 0), $leadActions)),
                // omni_purchase já soma site, app e loja.
                'sales' => (float) ($actions['omni_purchase'] ?? $actions['purchase'] ?? 0),
                'revenue' => (float) ($values['omni_purchase'] ?? $values['purchase'] ?? 0),
            ];
        }, $insights);
    }

    /** Cron: contas vencidas, poucas por vez. */
    public function syncDue(): void
    {
        $started = time();
        $settings = MetaSetting::withoutGlobalScope('organization')->where('sync_every', '>', 0)->get();

        foreach ($settings as $setting) {
            app(CurrentOrganization::class)->set(Organization::findOrFail($setting->organization_id));
            $due = AdAccount::where('platform', 'meta')->whereNotNull('external_id')
                ->whereHas('client', fn ($q) => $q->whereNull('deleted_at')->where('status', '!=', 'ended'))
                ->where(fn ($q) => $q->whereNull('synced_at')->orWhere('synced_at', '<=', now()->subHours($setting->sync_every)->addMinutes(5)))
                ->orderBy('synced_at')->limit(10)->get();

            foreach ($due as $account) {
                if (time() - $started > 120) {
                    return;
                }
                try {
                    $this->account($account);
                } catch (MetaException) {
                    // Fica registrado na conta.
                }
            }
        }
    }
}
