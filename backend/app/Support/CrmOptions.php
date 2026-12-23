<?php

namespace App\Support;

final class CrmOptions
{
    /** nome, tipo (open|won|lost), probabilidade de fechamento usada na previsão. */
    public const DEFAULT_STAGES = [
        ['Novo lead', 'open', 10], ['Primeiro contato', 'open', 20], ['Qualificação', 'open', 30],
        ['Em negociação', 'open', 50], ['Proposta enviada', 'open', 60], ['Follow-up', 'open', 70],
        ['Fechado', 'won', 100], ['Perdido', 'lost', 0],
    ];

    public const SOURCES = [
        'referral' => 'Indicação', 'instagram' => 'Instagram', 'facebook' => 'Facebook', 'google' => 'Google',
        'website' => 'Site', 'whatsapp' => 'WhatsApp', 'prospecting' => 'Prospecção', 'event' => 'Evento', 'other' => 'Outra',
    ];

    public const PROPOSAL_STATUSES = ['draft' => 'Rascunho', 'sent' => 'Enviada', 'accepted' => 'Aceita', 'rejected' => 'Recusada'];
}
