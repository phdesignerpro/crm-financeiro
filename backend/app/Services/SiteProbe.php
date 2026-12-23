<?php

namespace App\Services;

/**
 * Consulta um site informado pelo usuário. Como o endereço é livre, só conecta em IPs públicos,
 * nas portas 80 e 443, fixando o IP resolvido e sem seguir redirecionamentos (proteção contra SSRF).
 */
class SiteProbe
{
    private const TIMEOUT = 10;

    /** @return array{status: ?int, ms: ?int, error: ?string, ssl_expires_on: ?string} */
    public function check(string $url): array
    {
        $parts = parse_url($url);
        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? '';
        $port = $parts['port'] ?? ($scheme === 'https' ? 443 : 80);

        if (! in_array($scheme, ['http', 'https'], true) || $host === '' || ! $this->allowedPort($port)) {
            return $this->result(error: 'Endereço não permitido.');
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        if ($ips === []) {
            return $this->result(error: 'Domínio não encontrado (DNS).');
        }
        foreach ($ips as $ip) {
            if (! $this->allowedIp($ip)) {
                return $this->result(error: 'Endereço não permitido.');
            }
        }

        $curl = curl_init($url);
        curl_setopt_array($curl, $this->options() + [
            CURLOPT_RESOLVE => ["{$host}:{$port}:{$ips[0]}"],
            CURLOPT_PROXY => '',
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => self::TIMEOUT,
            CURLOPT_CERTINFO => true,
            CURLOPT_USERAGENT => 'PHGrowthStudio-Monitor/1.0',
            // Basta o status: aborta no primeiro pedaço do corpo.
            CURLOPT_WRITEFUNCTION => fn () => 0,
        ]);
        curl_exec($curl);

        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $expires = null;
        $certificate = curl_getinfo($curl, CURLINFO_CERTINFO)[0]['Expire date'] ?? null;
        if ($certificate && ($time = strtotime($certificate))) {
            $expires = gmdate('Y-m-d', $time);
        }

        if ($status === 0) {
            $error = match (curl_errno($curl)) {
                CURLE_OPERATION_TIMEDOUT => 'Tempo esgotado.',
                35, 51, 60 => 'Certificado SSL inválido ou vencido.',
                default => 'Não foi possível conectar.',
            };

            return $this->result(error: $error, ssl: $expires);
        }

        return $this->result($status, (int) round(curl_getinfo($curl, CURLINFO_TOTAL_TIME) * 1000), ssl: $expires);
    }

    /** 401, 403 e 429 indicam servidor no ar que barra robôs. */
    public static function isUp(?int $status): bool
    {
        return $status !== null && ($status < 400 || in_array($status, [401, 403, 429], true));
    }

    protected function allowedIp(string $ip): bool
    {
        return (bool) filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_GLOBAL_RANGE);
    }

    protected function allowedPort(int $port): bool
    {
        return in_array($port, [80, 443], true);
    }

    protected function options(): array
    {
        return [];
    }

    private function result(?int $status = null, ?int $ms = null, ?string $error = null, ?string $ssl = null): array
    {
        return ['status' => $status, 'ms' => $ms, 'error' => $error, 'ssl_expires_on' => $ssl];
    }
}
