<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** CPF (11 dígitos) ou CNPJ, inclusive o alfanumérico em vigor desde julho de 2026. */
class CpfCnpj implements ValidationRule
{
    public static function normalize(?string $value): ?string
    {
        $clean = strtoupper(preg_replace('/[.\-\/\s]/', '', (string) $value));

        return $clean === '' ? null : $clean;
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $document = (string) $value;

        $valid = match (true) {
            preg_match('/^\d{11}$/', $document) === 1 => $this->check($document, fn (int $length) => range($length + 1, 2)),
            preg_match('/^[0-9A-Z]{12}\d{2}$/', $document) === 1 => $this->check($document, fn (int $length) => array_slice([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], -$length)),
            default => false,
        };

        if (! $valid) {
            $fail('CPF ou CNPJ inválido.');
        }
    }

    /** Módulo 11 sobre os dois dígitos finais. Cada caractere vale seu código ASCII menos 48. */
    private function check(string $document, Closure $weights): bool
    {
        if (count(array_unique(str_split($document))) === 1) {
            return false;
        }

        foreach ([2, 1] as $missing) {
            $length = strlen($document) - $missing;
            $sum = 0;

            foreach ($weights($length) as $i => $weight) {
                $sum += (ord($document[$i]) - 48) * $weight;
            }

            $digit = $sum % 11 < 2 ? 0 : 11 - $sum % 11;

            if ($digit !== (int) $document[$length]) {
                return false;
            }
        }

        return true;
    }
}
