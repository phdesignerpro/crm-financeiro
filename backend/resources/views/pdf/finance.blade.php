@php
    $money = fn ($value) => 'R$ '.number_format((float) $value, 2, ',', '.');
    $month = fn ($value) => substr($value, 5).'/'.substr($value, 0, 4);
@endphp
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
    @page { margin: 40px; }
    body { font-family: 'DejaVu Sans', sans-serif; font-size: 10px; color: #1f1f26; }
    h1 { font-size: 17px; margin: 0 0 2px; }
    h2 { font-size: 12px; margin: 18px 0 4px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 5px 6px; border-bottom: 1px solid #e6e6ec; text-align: right; }
    th { background: #f2f2f6; }
    th:first-child, td:first-child { text-align: left; }
    .muted { color: #6b6b76; }
</style>
</head>
<body>
    <h1>Relatório financeiro · {{ $organization->name }}</h1>
    <div class="muted">{{ $month($report['period']['from']) }} a {{ $month($report['period']['to']) }} · gerado em {{ now($organization->timezone)->format('d/m/Y H:i') }} · uso interno</div>

    <h2>Resultado por mês</h2>
    <table>
        <tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Lucro</th><th>Recebido</th><th>Pago</th></tr>
        @foreach ($report['months'] as $row)
            <tr><td>{{ $month($row['month']) }}</td><td>{{ $money($row['income']) }}</td><td>{{ $money($row['expense']) }}</td><td>{{ $money($row['profit']) }}</td><td>{{ $money($row['received']) }}</td><td>{{ $money($row['paid']) }}</td></tr>
        @endforeach
        <tr><td><strong>Total</strong></td><td><strong>{{ $money($report['totals']['income']) }}</strong></td><td><strong>{{ $money($report['totals']['expense']) }}</strong></td><td><strong>{{ $money($report['totals']['profit']) }}</strong></td><td></td><td></td></tr>
    </table>
    <p>Inadimplência atual: {{ $report['overdue']['count'] }} lançamentos, {{ $money($report['overdue']['amount']) }}.
        Verba de anúncios no período (fora do resultado): {{ $money($report['totals']['ad_spend']) }}.</p>

    <h2>Despesas por categoria</h2>
    <table>
        @forelse ($report['categories'] as $row)<tr><td>{{ $row['name'] }}</td><td>{{ $money($row['amount']) }}</td></tr>@empty<tr><td class="muted">Sem despesas.</td></tr>@endforelse
    </table>

    <h2>Resultado por cliente</h2>
    <table>
        <tr><th>Cliente</th><th>Receitas</th><th>Custos diretos</th><th>Lucro</th><th>Horas</th><th>Lucro/hora</th></tr>
        @foreach ($report['clients'] as $row)
            <tr><td>{{ $row['name'] }}</td><td>{{ $money($row['income']) }}</td><td>{{ $money($row['expense']) }}</td><td>{{ $money($row['profit']) }}</td>
                <td>{{ intdiv($row['minutes'], 60) }}h{{ str_pad($row['minutes'] % 60, 2, '0', STR_PAD_LEFT) }}</td><td>{{ $row['per_hour'] === null ? '—' : $money($row['per_hour']) }}</td></tr>
        @endforeach
    </table>
</body>
</html>
