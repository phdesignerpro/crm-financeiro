<?php

namespace App\Services\Meta;

use RuntimeException;

/** Mensagem segura para exibir: nunca contém token. */
class MetaException extends RuntimeException
{
    public function __construct(string $message, public bool $uncertain = false)
    {
        parent::__construct(mb_substr($message, 0, 300));
    }
}
