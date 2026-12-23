<?php

namespace App\Services;

use App\Models\Membership;
use App\Models\Notice;
use App\Models\Organization;
use App\Models\Site;
use App\Models\SiteRenewal;
use App\Support\CurrentOrganization;
use App\Support\SiteOptions;
use Carbon\CarbonImmutable;

class SiteMonitor
{
    private const BATCH = 15;

    public function __construct(private SiteProbe $probe) {}

    /** Cron: os sites há mais tempo sem consulta, de todas as agências. */
    public function checkDue(): int
    {
        $sites = Site::withoutGlobalScope('organization')->where('monitor', true)
            // A cada 30 minutos; após uma falha, confirma na rodada seguinte.
            ->where(fn ($q) => $q->whereNull('checked_at')->orWhere('checked_at', '<=', now()->subMinutes(29))
                ->orWhere(fn ($q) => $q->where('failures', 1)->where('checked_at', '<=', now()->subMinutes(5))))
            ->orderBy('checked_at')->limit(self::BATCH)->get();

        foreach ($sites as $site) {
            app(CurrentOrganization::class)->set(Organization::findOrFail($site->organization_id));
            if ($site->client()->first()?->trashed() === false) {
                $this->check($site);
            }
        }

        return $sites->count();
    }

    public function check(Site $site): void
    {
        $result = $this->probe->check($site->url);
        $up = SiteProbe::isUp($result['status']);
        $wasDown = $site->down_since !== null;

        $site->forceFill([
            'checked_at' => now(), 'http_status' => $result['status'], 'response_ms' => $result['ms'], 'check_error' => $result['error'],
            'failures' => $up ? 0 : min($site->failures + 1, 60000),
            'ssl_expires_on' => $result['ssl_expires_on'] ?? $site->ssl_expires_on,
        ]);
        if ($up) {
            $site->down_since = null;
        } elseif ($site->failures >= 2) {
            // Uma falha isolada não gera alerta.
            $site->down_since ??= now();
        }
        $site->save();

        if ($up && $wasDown) {
            $this->notify($site, "Site voltou ao ar: {$site->name}");
        } elseif (! $wasDown && $site->down_since) {
            $this->notify($site, "Site fora do ar: {$site->name}");
        }
    }

    /** Cron diário: avisa vencimentos e certificados a 30 dias, 7 dias e no dia. */
    public function reminders(): void
    {
        foreach (Organization::all() as $organization) {
            app(CurrentOrganization::class)->set($organization);
            $today = CarbonImmutable::parse(CarbonImmutable::now($organization->timezone)->toDateString());
            $live = fn ($q) => $q->whereHas('client', fn ($c) => $c->whereNull('deleted_at'));

            foreach (SiteRenewal::with('site')->whereHas('site', $live)->where('due_date', '<=', $today->addDays(30))->get() as $renewal) {
                $days = (int) $today->diffInDays($renewal->due_date, false);
                $level = $this->level($days);
                if ($renewal->notice !== null && $renewal->notice <= $level) {
                    continue;
                }
                $label = $renewal->description ?: SiteOptions::KINDS[$renewal->kind];
                $this->notify($renewal->site, "{$label} de {$renewal->site->name} ".$this->phrase($days));
                $renewal->forceFill(['notice' => $level])->save();
            }

            foreach (Site::where($live)->where('monitor', true)->whereNotNull('ssl_expires_on')->get() as $site) {
                $days = (int) $today->diffInDays($site->ssl_expires_on, false);
                // Certificados automáticos renovam cerca de 30 dias antes; só preocupa abaixo de 14.
                if ($days > 14) {
                    if ($site->ssl_notice !== null) {
                        $site->forceFill(['ssl_notice' => null])->save();
                    }

                    continue;
                }
                $level = $this->level($days);
                if ($site->ssl_notice !== null && $site->ssl_notice <= $level) {
                    continue;
                }
                $this->notify($site, "Certificado SSL de {$site->name} ".$this->phrase($days));
                $site->forceFill(['ssl_notice' => $level])->save();
            }
        }
    }

    private function level(int $days): int
    {
        return $days <= 0 ? 0 : ($days <= 7 ? 7 : 30);
    }

    private function phrase(int $days): string
    {
        return match (true) {
            $days < 0 => 'venceu',
            $days === 0 => 'vence hoje',
            $days === 1 => 'vence amanhã',
            default => "vence em {$days} dias",
        };
    }

    /** Responsável pelo site; sem responsável, proprietários e administradores. */
    private function notify(Site $site, string $title): void
    {
        $active = Membership::with('role')->where('is_active', true)->get()->filter(fn ($m) => $m->allows('sites.view'));
        $targets = $active->where('id', $site->assignee_id);
        if ($targets->isEmpty()) {
            $targets = $active->filter(fn ($m) => in_array($m->role->key, ['owner', 'admin'], true));
        }

        foreach ($targets as $membership) {
            Notice::create(['user_id' => $membership->user_id, 'title' => mb_substr($title, 0, 255), 'link' => "/sites?site={$site->id}"]);
        }
    }
}
