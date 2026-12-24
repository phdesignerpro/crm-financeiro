@php
    $money = fn ($value) => 'R$ '.number_format((float) $value, 2, ',', '.');
    $color = preg_match('/^#[0-9a-fA-F]{6}$/', $organization->primary_color) ? $organization->primary_color : '#d5020a';
@endphp
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
    @page { margin: 48px 48px 64px; }
    body { font-family: 'DejaVu Sans', sans-serif; font-size: 11px; color: #1f1f26; line-height: 1.5; }
    h1 { font-size: 20px; margin: 24px 0 4px; }
    .brand { border-bottom: 3px solid {{ $color }}; padding-bottom: 12px; }
    .brand img { height: 40px; vertical-align: middle; margin-right: 10px; }
    .brand span { font-size: 16px; font-weight: bold; vertical-align: middle; }
    .muted { color: #6b6b76; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th { text-align: left; background: #f2f2f6; padding: 7px; font-size: 10px; }
    td { padding: 7px; border-bottom: 1px solid #e6e6ec; vertical-align: top; }
    .right { text-align: right; white-space: nowrap; }
    .total { font-size: 14px; font-weight: bold; color: {{ $color }}; }
    .text { white-space: pre-wrap; }
</style>
</head>
<body>
    <div class="brand">
        @if ($logo)<img src="{{ $logo }}" alt="">@endif
        <span>{{ $organization->name }}</span>
    </div>

    <h1>{{ $proposal->title }}</h1>
    <div class="muted">
        Proposta {{ $proposal->code() }} · {{ $proposal->created_at->timezone($organization->timezone)->format('d/m/Y') }}
        @if ($proposal->valid_until) · Válida até {{ $proposal->valid_until->format('d/m/Y') }} @endif
    </div>
    <p>Para: <strong>{{ $lead->name }}</strong>@if ($lead->contact_name) — A/C {{ $lead->contact_name }}@endif</p>

    @if ($proposal->introduction)<p class="text">{{ $proposal->introduction }}</p>@endif

    <table>
        <thead><tr><th>Descrição</th><th class="right">Qtd.</th><th class="right">Valor unitário</th><th class="right">Total</th></tr></thead>
        <tbody>
            @foreach ($proposal->items as $item)
                <tr>
                    <td class="text">{{ $item['description'] }}@if ($item['billing'] === 'monthly') <span class="muted">(mensal)</span>@endif</td>
                    <td class="right">{{ $item['quantity'] }}</td>
                    <td class="right">{{ $money($item['unit_price']) }}</td>
                    <td class="right">{{ $money($item['unit_price'] * $item['quantity']) }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <p class="right">
        @if ((float) $proposal->total_monthly > 0)<span class="total">Mensalidade: {{ $money($proposal->total_monthly) }}</span><br>@endif
        @if ((float) $proposal->total_one_time > 0)<span class="total">Investimento único: {{ $money($proposal->total_one_time) }}</span>@endif
    </p>

    @if ($proposal->terms)
        <h3>Condições</h3>
        <p class="text">{{ $proposal->terms }}</p>
    @endif
</body>
</html>
