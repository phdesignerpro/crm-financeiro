<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class InvitationNotification extends Notification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public function __construct(private string $organization, private string $url, private int $days) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Convite para {$this->organization} — PH Growth Studio")
            ->greeting('Olá!')
            ->line("Você foi convidado para acessar {$this->organization} no PH Growth Studio.")
            ->action('Aceitar convite', $this->url)
            ->line("O convite expira em {$this->days} dias. Se não esperava por ele, ignore este e-mail.")
            ->salutation('PH Growth Studio');
    }
}
