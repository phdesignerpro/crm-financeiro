@php
    $money = fn ($v) => $v === null ? '—' : 'R$ '.number_format((float) $v, 2, ',', '.');
    $num = fn ($v) => $v === null ? '—' : rtrim(rtrim(number_format((float) $v, 2, ',', '.'), '0'), ',');
    $day = fn ($v) => \Carbon\CarbonImmutable::parse($v)->format('d/m/Y');
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $organization->primary_color) ? $organization->primary_color : '#d5020a';
    $platforms = ['meta' => 'Meta Ads', 'google' => 'Google Ads'];
@endphp
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
    @page { margin: 44px; }
    body { font-family: 'DejaVu Sans', sans-serif; font-size: 10px; color: #1f1f26; line-height: 1.45; }
    h1 { font-size: 18px; margin: 0; }
    h2 { font-size: 12px; margin: 18px 0 6px; border-bottom: 2px solid {{ $color }}; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 4px 6px; border-bottom: 1px solid #e6e6ec; text-align: left; }
    th { background: #f2f2f6; }
    .muted { color: #6b6b76; }
    .text { white-space: pre-wrap; }
</style>
</head>
<body>
    <h1>{{ $client }}</h1>
    <div class="muted">{{ $organization->name }} · {{ $day($report->period_from) }} a {{ $day($report->period_to) }}@if ($internal) · USO INTERNO, NÃO ENVIAR AO CLIENTE @endif</div>

    @if ($report->summary)
        <h2>Conclusões e próximos passos</h2>
        <div class="text">{{ $report->summary }}</div>
    @endif

    @if ($data['traffic'])
        @php
            $t = $data['traffic']['totals'];
            $p = $data['traffic']['previous'];
            $change = fn ($a, $b) => $a === null || ! $b ? '—' : ($a >= $b ? '+' : '-').number_format(abs(($a - $b) / $b * 100), 1, ',', '.').'%';
            $comparedRange = isset($data['compare']) ? ' ('.$day($data['compare']['from']).' a '.$day($data['compare']['to']).')' : '';
        @endphp
        <h2>Tráfego pago</h2>
        <table>
            <tr><th>Indicador</th><th>Período</th><th>Comparação{{ $comparedRange }}</th><th>Variação</th></tr>
            @foreach ([['Investimento', 'spend', $money], ['Impressões', 'impressions', $num], ['Cliques', 'clicks', $num], ['CTR (%)', 'ctr', $num], ['Leads', 'leads', $num], ['Custo por lead', 'cpl', $money], ['Vendas', 'sales', $num], ['ROAS', 'roas', $num]] as [$label, $key, $format])
                <tr><td>{{ $label }}</td><td>{{ $format($t[$key]) }}</td><td>{{ $format($p[$key]) }}</td><td>{{ $change($t[$key], $p[$key]) }}</td></tr>
            @endforeach
        </table>
        <p></p>
        <table>
            <tr><th>Campanha</th><th>Plataforma</th><th>Investimento</th><th>Cliques</th><th>Leads</th><th>Custo por lead</th><th>Leads antes</th><th>Custo antes</th></tr>
            @foreach ($data['traffic']['campaigns'] as $c)
                <tr><td>{{ $c['name'] }}</td><td>{{ $platforms[$c['platform']] }}</td><td>{{ $money($c['spend']) }}</td><td>{{ $num($c['clicks']) }}</td><td>{{ $num($c['leads']) }}</td><td>{{ $money($c['cpl']) }}</td><td>{{ $num($c['previous']['leads'] ?? null) }}</td><td>{{ $money($c['previous']['cpl'] ?? null) }}</td></tr>
            @endforeach
        </table>
    @endif

    @if ($data['social']['published'])
        <h2>Conteúdos publicados ({{ count($data['social']['published']) }})</h2>
        <table>@foreach ($data['social']['published'] as $p)<tr><td style="width: 70px">{{ $day($p['date']) }}</td><td>{{ $p['title'] }}</td></tr>@endforeach</table>
    @endif

    @if ($data['deliveries'])
        <h2>Entregas concluídas</h2>
        <table>@foreach ($data['deliveries'] as $d)<tr><td style="width: 70px">{{ $day($d['date']) }}</td><td>{{ $d['title'] }}</td></tr>@endforeach</table>
    @endif

    @if ($data['maintenance'])
        <h2>Manutenção de sites</h2>
        <table>@foreach ($data['maintenance'] as $m)<tr><td>{{ $m['site'] }}</td><td>{{ $m['count'] }} atividade(s)</td></tr>@endforeach</table>
    @endif

    @if ($internal)
        @php($i = $data['internal'])
        <h2>Interno</h2>
        <p>{{ $i['tasks_done'] }} tarefa(s) concluída(s) · {{ intdiv($i['minutes'], 60) }}h{{ str_pad($i['minutes'] % 60, 2, '0', STR_PAD_LEFT) }} registradas
            @if ($finance) · receitas {{ $money($i['income']) }} · custos diretos {{ $money($i['expense']) }} @endif</p>
        @if ($i['optimizations'])
            <table><tr><th>Data</th><th>Otimização</th></tr>@foreach ($i['optimizations'] as $o)<tr><td style="width: 70px">{{ $day($o['date']) }}</td><td>{{ $o['body'] }}</td></tr>@endforeach</table>
        @endif
        @if ($i['maintenance'])
            <table><tr><th>Data</th><th>Site</th><th>Manutenção</th></tr>@foreach ($i['maintenance'] as $m)<tr><td style="width: 70px">{{ $day($m['date']) }}</td><td>{{ $m['site'] }}</td><td>{{ $m['body'] }}</td></tr>@endforeach</table>
        @endif
    @endif
</body>
</html>
