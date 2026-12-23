<?php

namespace App\Services;

use Illuminate\Validation\ValidationException;

/**
 * Lê relatórios exportados do Meta Ads e do Google Ads com detalhamento por dia.
 * Aceita UTF-8 ou UTF-16, separado por vírgula, ponto e vírgula ou tabulação.
 */
class AdCsv
{
    public const FIELDS = ['date' => 'Dia', 'campaign' => 'Campanha', 'spend' => 'Investimento', 'impressions' => 'Impressões', 'clicks' => 'Cliques', 'leads' => 'Leads', 'sales' => 'Vendas', 'revenue' => 'Valor das vendas'];

    private const REQUIRED = ['date', 'campaign', 'spend'];

    /** Nomes usuais das colunas, em ordem de preferência. */
    private const ALIASES = [
        'date' => ['dia', 'day', 'data', 'date'],
        'campaign' => ['nome da campanha', 'campaign name', 'campanha', 'campaign'],
        'spend' => ['valor usado (brl)', 'amount spent (brl)', 'valor usado', 'amount spent', 'valor gasto (brl)', 'valor gasto', 'custo', 'cost'],
        'impressions' => ['impressoes', 'impressions', 'impr.', 'impr'],
        'clicks' => ['cliques no link', 'link clicks', 'cliques', 'clicks', 'cliques (todos)', 'clicks (all)'],
        'leads' => ['leads', 'cadastros', 'cadastros no meta', 'conversoes', 'conversions'],
        'sales' => ['compras', 'purchases', 'vendas'],
        'revenue' => ['valor de conversao de compras', 'purchases conversion value', 'valor de conv.', 'conv. value', 'valor das conversoes'],
    ];

    private const MAX_ROWS = 20000;

    /**
     * @param  array<string, ?int>  $mapping  coluna escolhida para cada campo; vazio = detectar
     * @return array{headers: list<string>, mapping: array<string, ?int>, format: string, rows: list<array<string, mixed>>, skipped: int}
     */
    public function parse(string $content, array $mapping = [], ?string $format = null): array
    {
        $lines = $this->lines($content);
        [$start, $headers] = $this->header($lines);
        $data = array_slice($lines, $start + 1);

        if (count($data) > self::MAX_ROWS) {
            $this->fail('O arquivo tem mais de 20 mil linhas. Exporte um período menor.');
        }

        $detected = $this->detect($headers);
        foreach (array_keys(self::FIELDS) as $field) {
            $mapping[$field] = array_key_exists($field, $mapping) ? $mapping[$field] : $detected[$field];
        }

        foreach (self::REQUIRED as $field) {
            if ($mapping[$field] === null || ! isset($headers[$mapping[$field]])) {
                return ['headers' => $headers, 'mapping' => $mapping, 'format' => $format ?? 'br', 'rows' => [], 'skipped' => count($data)];
            }
        }

        $format ??= $this->numberFormat($data, $mapping);
        $rows = [];
        $skipped = 0;

        foreach ($data as $cells) {
            $value = fn (string $field) => $mapping[$field] === null ? '' : trim($cells[$mapping[$field]] ?? '');
            $date = $this->date($value('date'));
            $campaign = $value('campaign');

            // Linhas de total e rodapés não têm data válida.
            if ($date === null || $campaign === '' || $campaign === '--') {
                $skipped++;

                continue;
            }

            $row = ['date' => $date, 'campaign' => mb_substr($campaign, 0, 191)];
            foreach (['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue'] as $field) {
                $row[$field] = min($this->number($value($field), $format), 999999999);
            }

            // Mesma campanha e dia em várias linhas (quebra por posicionamento, por exemplo): soma.
            $key = $date.'|'.mb_strtolower($row['campaign']);
            if (isset($rows[$key])) {
                foreach (['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue'] as $field) {
                    $rows[$key][$field] += $row[$field];
                }
            } else {
                $rows[$key] = $row;
            }
        }

        return ['headers' => $headers, 'mapping' => $mapping, 'format' => $format, 'rows' => array_values($rows), 'skipped' => $skipped];
    }

    private function lines(string $content): array
    {
        if (str_starts_with($content, "\xFF\xFE") || str_starts_with($content, "\xFE\xFF")) {
            $content = mb_convert_encoding(substr($content, 2), 'UTF-8', str_starts_with($content, "\xFF\xFE") ? 'UTF-16LE' : 'UTF-16BE');
        }
        $content = preg_replace('/^\xEF\xBB\xBF/', '', $content);

        if (! mb_check_encoding($content, 'UTF-8')) {
            $content = mb_convert_encoding($content, 'UTF-8', 'Windows-1252');
        }

        $sample = implode("\n", array_slice(explode("\n", $content), 0, 8));
        $delimiter = collect(["\t", ';', ','])->sortByDesc(fn ($d) => substr_count($sample, $d))->first();

        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $content);
        rewind($stream);
        $lines = [];

        while (($cells = fgetcsv($stream, null, $delimiter, '"', '')) !== false && count($lines) <= self::MAX_ROWS + 20) {
            $lines[] = $cells;
        }

        return $lines;
    }

    /** Os relatórios do Google trazem título e período antes do cabeçalho. */
    private function header(array $lines): array
    {
        foreach (array_slice($lines, 0, 15, true) as $index => $cells) {
            $detected = $this->detect($cells);

            if ($detected['campaign'] !== null && ($detected['spend'] !== null || $detected['date'] !== null)) {
                return [$index, array_map(fn ($c) => trim((string) $c), $cells)];
            }
        }

        $this->fail('Não encontrei o cabeçalho. Exporte o relatório de campanhas em CSV.');
    }

    private function detect(array $headers): array
    {
        $normalized = array_map(fn ($h) => strtr(mb_strtolower(trim((string) $h)), ['á' => 'a', 'ã' => 'a', 'â' => 'a', 'é' => 'e', 'ê' => 'e', 'í' => 'i', 'ó' => 'o', 'õ' => 'o', 'ô' => 'o', 'ú' => 'u', 'ç' => 'c']), $headers);
        $result = [];

        foreach (self::ALIASES as $field => $aliases) {
            $result[$field] = null;

            foreach ($aliases as $alias) {
                $found = array_search($alias, $normalized, true);

                if ($found !== false) {
                    $result[$field] = $found;
                    break;
                }
            }
        }

        return $result;
    }

    private function date(string $value): ?string
    {
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m)) {
            [, $y, $month, $day] = $m;
        } elseif (preg_match('/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/', $value, $m)) {
            [, $day, $month, $y] = $m;
        } else {
            return null;
        }

        return checkdate((int) $month, (int) $day, (int) $y) ? sprintf('%04d-%02d-%02d', $y, $month, $day) : null;
    }

    /** br: 1.234,56 · en: 1,234.56. Decide pelos separadores decimais encontrados nos valores em dinheiro. */
    private function numberFormat(array $data, array $mapping): string
    {
        $br = $en = 0;

        foreach (array_slice($data, 0, 500) as $cells) {
            foreach (['spend', 'revenue'] as $field) {
                $value = $mapping[$field] === null ? '' : trim($cells[$mapping[$field]] ?? '');
                $br += preg_match('/,\d{1,2}$/', $value);
                $en += preg_match('/\.\d{1,2}$/', $value);
            }
        }

        return $en > $br ? 'en' : 'br';
    }

    private function number(string $value, string $format): float
    {
        $value = preg_replace('/[^\d.,-]/', '', $value);
        $value = $format === 'br' ? str_replace(['.', ','], ['', '.'], $value) : str_replace(',', '', $value);

        return is_numeric($value) ? max(0, round((float) $value, 2)) : 0;
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['file' => $message]);
    }
}
