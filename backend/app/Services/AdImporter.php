<?php

namespace App\Services;

use App\Models\AdAccount;
use App\Models\AdCampaign;
use App\Models\AdMetric;
use Illuminate\Support\Facades\DB;

/** Grava resultados diários por campanha, vindos de CSV ou da API. */
class AdImporter
{
    public function save(AdAccount $account, array $rows): void
    {
        DB::transaction(function () use ($account, $rows) {
            // Serializa gravações da mesma conta.
            AdAccount::whereKey($account->id)->lockForUpdate()->first();
            $all = AdCampaign::where('account_id', $account->id)->get();
            $byId = $all->whereNotNull('external_id')->keyBy('external_id');
            $byName = $all->keyBy(fn ($c) => mb_strtolower($c->name));
            $records = [];
            $now = now();

            foreach ($rows as $row) {
                $external = $row['external_id'] ?? null;
                $key = mb_strtolower($row['campaign']);
                $campaign = ($external ? $byId[$external] ?? null : null) ?? $byName[$key] ?? null;
                if (! $campaign || ($external && $campaign->external_id && $campaign->external_id !== $external)) {
                    // Mesmo nome, outra campanha na plataforma: o nome precisa ser único na conta.
                    $name = isset($byName[$key]) && $external ? mb_substr($row['campaign'], 0, 170)." ({$external})" : $row['campaign'];
                    $campaign = AdCampaign::create(['account_id' => $account->id, 'name' => $name, 'external_id' => $external]);
                    $byName[mb_strtolower($name)] = $campaign;
                } elseif ($external && ! $campaign->external_id) {
                    $campaign->update(['external_id' => $external]);
                }
                if ($external) {
                    $byId[$external] = $campaign;
                }
                $records[$campaign->id.'|'.$row['date']] = collect($row)->only('date', 'spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue')->all() + [
                    'organization_id' => $account->organization_id, 'campaign_id' => $campaign->id, 'created_at' => $now, 'updated_at' => $now,
                ];
            }

            // Mesmo dia e campanha é substituído, nunca somado.
            foreach (array_chunk(array_values($records), 500) as $chunk) {
                AdMetric::query()->upsert($chunk, ['campaign_id', 'date'], ['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue', 'updated_at']);
            }
        });
    }
}
