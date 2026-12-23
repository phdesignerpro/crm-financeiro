<?php

namespace App\Services\Ai;

use RuntimeException;

/** Mensagem segura para mostrar ao usuário (nunca contém a chave nem o corpo do pedido). */
class AiException extends RuntimeException
{
    public function __construct(string $message, public int $inputTokens = 0, public int $outputTokens = 0)
    {
        parent::__construct($message);
    }

    public static function fromStatus(?int $status): self
    {
        return new self(match (true) {
            $status === 401, $status === 403 => 'O provedor recusou a chave de API. Confira a chave e as permissões.',
            $status === 402 => 'A conta no provedor está sem crédito.',
            $status === 404 => 'Modelo não encontrado. Escolha outro nas configurações.',
            $status === 429 => 'Limite do provedor atingido (ou conta sem crédito). Tente mais tarde.',
            $status === 400 => 'O provedor recusou o pedido. Tente outro modelo.',
            $status >= 500 => 'O provedor está instável. Tente novamente.',
            default => 'Não foi possível falar com o provedor de IA.',
        });
    }
}
