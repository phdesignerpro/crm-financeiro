<?php

namespace App\Services;

use App\Models\ClientService;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\FinanceRecurrence;
use App\Models\FinanceSetting;
use App\Models\Organization;
use App\Support\CurrentOrganization;
use App\Support\FinanceOptions;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Gera os lançamentos de um mês (mensalidades, serviços avulsos iniciados no mês e lançamentos recorrentes).
 * Idempotente: o que já foi gerado, mesmo que depois excluído, não é recriado.
 */
class FinanceGenerator
{
    public function month(CarbonImmutable $month): int
    {
        $month = $month->startOfMonth();
        $end = $month->endOfMonth()->toDateString();
        $organization = app(CurrentOrganization::class)->id();

        $created = DB::transaction(function () use ($month, $end, $organization) {
            // Serializa o cron e o botão na mesma agência.
            Organization::whereKey($organization)->lockForUpdate()->first();
            $created = 0;

            $categories = FinanceCategory::where('kind', 'income')->pluck('id', 'name');
            $services = ClientService::with(['client', 'service'])
                ->whereHas('client', fn ($q) => $q->whereNotIn('status', ['paused', 'ended']))
                ->where('status', 'active')->where('amount', '>', 0)->where('start_date', '<=', $end)
                ->where(fn ($q) => $q->whereNull('end_date')->orWhere('end_date', '>=', $month->toDateString()))
                // Avulso é cobrado uma vez, no mês em que começa.
                ->where(fn ($q) => $q->where('billing', 'monthly')->orWhere('start_date', '>=', $month->toDateString()))
                ->get();
            $done = FinanceEntry::withTrashed()->where('competence', $month->toDateString())->whereNotNull('client_service_id')->pluck('client_service_id')->flip();
            $oneTimeDone = FinanceEntry::withTrashed()->whereIn('client_service_id', $services->where('billing', 'one_time')->pluck('id'))->pluck('client_service_id')->flip();

            foreach ($services as $item) {
                if ($done->has($item->id) || ($item->billing === 'one_time' && $oneTimeDone->has($item->id))) {
                    continue;
                }

                $due = $this->day($month, $item->due_day ?? FinanceOptions::DEFAULT_DUE_DAY)->max($item->start_date->toDateString());
                $this->create([
                    'kind' => 'income',
                    'description' => mb_substr("{$item->service->name} · {$item->client->trade_name}", 0, 191),
                    'category_id' => $categories[$item->billing === 'monthly' ? 'Mensalidades' : 'Projetos avulsos'] ?? null,
                    'client_id' => $item->client_id,
                    'competence' => $month,
                    'due_date' => $due,
                    'amount' => $item->amount,
                    // Serviço contratado sai com nota; dá para tirar no lançamento.
                    'tax_rate' => FinanceSetting::current()->tax_rate,
                ], ['client_service_id' => $item->id]);
                $created++;
            }

            $doneFixed = FinanceEntry::withTrashed()->where('competence', $month->toDateString())->whereNotNull('recurrence_id')->pluck('recurrence_id')->flip();

            $recurrences = FinanceRecurrence::where('is_active', true)->where('start_month', '<=', $month->toDateString())
                // Cliente pausado, encerrado ou excluído não gera cobrança.
                ->where(fn ($q) => $q->whereNull('client_id')->orWhereHas('client', fn ($c) => $c->whereNotIn('status', ['paused', 'ended'])))
                ->get();

            foreach ($recurrences as $fixed) {
                // Anual entra só no mês do ano em que começou.
                if ($doneFixed->has($fixed->id) || ($fixed->frequency === 'yearly' && $fixed->start_month->month !== $month->month)) {
                    continue;
                }

                $this->create([
                    'kind' => $fixed->kind,
                    'client_id' => $fixed->client_id,
                    'tax_rate' => $fixed->tax_rate,
                    'description' => $fixed->description,
                    'category_id' => $fixed->category_id,
                    'competence' => $month,
                    'due_date' => $this->day($month, $fixed->due_day),
                    'amount' => $fixed->amount,
                ], ['recurrence_id' => $fixed->id]);
                $created++;
            }

            return $created;
        });
        app(TaxEstimate::class)->sync([$month]);

        return $created;
    }

    /** Usado pelo cron: mês atual de todas as agências. */
    public function currentMonthForAll(): void
    {
        $context = app(CurrentOrganization::class);

        foreach (Organization::all() as $organization) {
            $context->set($organization);
            $this->month(CarbonImmutable::now($organization->timezone));
        }
    }

    private function day(CarbonImmutable $month, int $day): CarbonImmutable
    {
        return $month->day(min($day, $month->daysInMonth));
    }

    private function create(array $data, array $origin): void
    {
        $entry = new FinanceEntry($data);
        $entry->forceFill($origin)->save();
    }
}
