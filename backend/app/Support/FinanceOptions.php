<?php

namespace App\Support;

final class FinanceOptions
{
    /** ad_spend é verba do cliente em anúncios: controlada à parte, fora da receita e do lucro. */
    public const KINDS = ['income' => 'Receita', 'expense' => 'Despesa', 'ad_spend' => 'Verba de anúncios'];

    public const PAYMENT_METHODS = ['pix' => 'Pix', 'boleto' => 'Boleto', 'card' => 'Cartão', 'transfer' => 'Transferência', 'cash' => 'Dinheiro', 'other' => 'Outro'];

    /** Como cada despesa entra no painel de saúde da empresa. */
    public const COST_GROUPS = ['fixed' => 'Custo fixo', 'variable' => 'Custo variável', 'prolabore' => 'Pró-labore', 'inss' => 'INSS', 'tax' => 'Imposto'];

    public const DEFAULT_CATEGORIES = [
        ['income', 'Mensalidades', null], ['income', 'Projetos avulsos', null], ['income', 'Outras receitas', null],
        ['expense', 'Pró-labore', 'prolabore'], ['expense', 'INSS', 'inss'], ['expense', 'Impostos e taxas', 'tax'],
        ['expense', 'Contador', 'fixed'], ['expense', 'Internet e telefone', 'fixed'], ['expense', 'Ferramentas e assinaturas', 'fixed'],
        ['expense', 'Inteligência artificial', 'fixed'], ['expense', 'Estrutura', 'fixed'],
        ['expense', 'Equipe e freelancers', 'variable'], ['expense', 'Marketing próprio', 'variable'], ['expense', 'Outras despesas', 'variable'],
    ];

    public const DEFAULT_DUE_DAY = 10;
}
