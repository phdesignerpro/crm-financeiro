<?php

namespace App\Services\Google;

use App\Models\AdAccount;
use App\Models\GoogleSetting;
use App\Models\Organization;
use App\Services\AdImporter;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;

class AdSync
{
    /** O que conta como lead em cada conta. Compras entram sempre como vendas. */
    public const LEAD_EVENTS = [
        'all' => 'Todas as conversões, menos compras',
        'category' => 'Só conversões de lead (formulário, ligação, contato, orçamento...)',
    ];

    private const LEAD_CATEGORIES = ['SUBMIT_LEAD_FORM', 'PHONE_CALL_LEAD', 'CONTACT', 'REQUEST_QUOTE', 'BOOK_APPOINTMENT', 'IMPORTED_LEAD', 'QUALIFIED_LEAD', 'CONVERTED_LEAD', 'MESSAGE_LEAD', 'SIGNUP'];

    private const PURCHASE_CATEGORIES = ['PURCHASE', 'STORE_SALE'];

    public function __construct(private GoogleAds $google, private AdImporter $importer) {}

    /**
     * Sem datas, traz os últimos 7 dias.
     *
     * @return int linhas gravadas
     */
    public function account(AdAccount $account, ?CarbonImmutable $from = null, ?CarbonImmutable $to = null): int
    {
        $to ??= CarbonImmutable::now(app(CurrentOrganization::class)->get()->timezone)->startOfDay();
        $from ??= $to->subDays(6);

        try {
            $rows = $this->fetch($account, $from, $to);
            $this->importer->save($account, $rows);
        } catch (GoogleException $e) {
            // synced_at também no erro, para o cron não insistir a cada hora.
            $account->forceFill(['synced_at' => now(), 'sync_error' => $e->getMessage()])->save();

            throw $e;
        }
        $account->forceFill(['synced_at' => now(), 'sync_error' => null])->save();

        return count($rows);
    }

    private function fetch(AdAccount $account, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $settings = GoogleSetting::first();
        if (! $settings?->refresh_token) {
            throw new GoogleException('Conecte o Google Ads nas Integrações primeiro.');
        }
        $id = str_replace('-', '', (string) $account->external_id);
        if ($account->platform !== 'google' || ! ctype_digit($id)) {
            throw new GoogleException('Vincule esta conta a uma conta do Google Ads.');
        }
        $period = "segments.date BETWEEN '{$from->toDateString()}' AND '{$to->toDateString()}'";

        $metrics = $this->google->search($settings, $id, $account->login_id, "SELECT campaign.id, campaign.name, customer.currency_code, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks FROM campaign WHERE {$period}");
        $conversions = $this->google->search($settings, $id, $account->login_id, "SELECT campaign.id, campaign.name, segments.date, segments.conversion_action_category, metrics.conversions, metrics.conversions_value FROM campaign WHERE {$period}");

        $rows = [];
        $blank = fn (array $row) => [
            'date' => $row['segments']['date'],
            'campaign' => mb_substr($row['campaign']['name'], 0, 191),
            'external_id' => (string) $row['campaign']['id'],
            'spend' => 0.0, 'impressions' => 0, 'clicks' => 0, 'leads' => 0.0, 'sales' => 0.0, 'revenue' => 0.0,
        ];
        foreach ($metrics as $row) {
            if (($row['customer']['currencyCode'] ?? 'BRL') !== 'BRL') {
                throw new GoogleException('A conta não está em reais (BRL): os valores não foram importados.');
            }
            $key = $row['campaign']['id'].'|'.$row['segments']['date'];
            $rows[$key] = array_merge($blank($row), [
                'spend' => round(($row['metrics']['costMicros'] ?? 0) / 1_000_000, 2),
                'impressions' => (int) ($row['metrics']['impressions'] ?? 0),
                'clicks' => (int) ($row['metrics']['clicks'] ?? 0),
            ]);
        }
        foreach ($conversions as $row) {
            $key = $row['campaign']['id'].'|'.$row['segments']['date'];
            $rows[$key] ??= $blank($row);
            $category = $row['segments']['conversionActionCategory'] ?? 'DEFAULT';
            $count = (float) ($row['metrics']['conversions'] ?? 0);
            if (in_array($category, self::PURCHASE_CATEGORIES, true)) {
                $rows[$key]['sales'] += $count;
                $rows[$key]['revenue'] += (float) ($row['metrics']['conversionsValue'] ?? 0);
            } elseif ($account->lead_event !== 'category' || in_array($category, self::LEAD_CATEGORIES, true)) {
                $rows[$key]['leads'] += $count;
            }
        }

        return array_values($rows);
    }

    /** Cron: contas vencidas, poucas por vez. */
    public function syncDue(): void
    {
        $started = time();
        $settings = GoogleSetting::withoutGlobalScope('organization')->where('sync_every', '>', 0)->whereNotNull('refresh_token')->get();

        foreach ($settings as $setting) {
            app(CurrentOrganization::class)->set(Organization::findOrFail($setting->organization_id));
            $due = AdAccount::where('platform', 'google')->whereNotNull('external_id')
                ->whereHas('client', fn ($q) => $q->whereNull('deleted_at')->where('status', '!=', 'ended'))
                ->where(fn ($q) => $q->whereNull('synced_at')->orWhere('synced_at', '<=', now()->subHours($setting->sync_every)->addMinutes(5)))
                ->orderBy('synced_at')->limit(10)->get();

            foreach ($due as $account) {
                if (time() - $started > 120) {
                    return;
                }
                try {
                    $this->account($account);
                } catch (GoogleException) {
                    // Fica registrado na conta.
                }
            }
        }
    }
}
