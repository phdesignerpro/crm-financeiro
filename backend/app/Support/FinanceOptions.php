<?php

namespace App\Support;

final class FinanceOptions
{
    /** ad_spend é verba do cliente em anúncios: controlada à parte, fora da receita e do lucro. */
    public const KINDS = ['income' => 'Receita', 'expense' => 'Despesa', 'ad_spend' => 'Verba de anúncios'];

    public const PAYMENT_METHODS = ['pix' => 'Pix', 'boleto' => 'Boleto', 'card' => 'Cartão', 'transfer' => 'Transferência', 'cash' => 'Dinheiro', 'other' => 'Outro'];

    public const DEFAULT_CATEGORIES = [
        ['income', 'Mensalidades'], ['income', 'Projetos avulsos'], ['income', 'Outras receitas'],
        ['expense', 'Equipe e freelancers'], ['expense', 'Ferramentas e assinaturas'], ['expense', 'Impostos e taxas'],
        ['expense', 'Marketing próprio'], ['expense', 'Estrutura'], ['expense', 'Outras despesas'],
    ];

    public const DEFAULT_DUE_DAY = 10;
}
