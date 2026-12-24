<?php

namespace App\Services\Google;

use RuntimeException;

/** Mensagem segura para exibir: nunca contém token nem segredo. */
class GoogleException extends RuntimeException
{
    public function __construct(string $message)
    {
        parent::__construct(mb_substr($message, 0, 300));
    }
}
