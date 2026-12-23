<?php

namespace App\Services;

use App\Models\Membership;
use App\Models\Notice;
use App\Models\SocialPost;
use App\Models\SocialPublication;
use App\Support\SocialOptions;

class SocialFlow
{
    public function setStatus(SocialPost $post, string $status, ?string $by = null): void
    {
        if ($post->status === $status) {
            return;
        }

        $from = SocialOptions::STATUSES[$post->status];
        $keepsApproval = in_array($status, ['approved', 'scheduled', 'published'], true);

        $post->forceFill([
            'status' => $status,
            'approved_at' => $status === 'approved' ? ($post->approved_at ?? now()) : ($keepsApproval ? $post->approved_at : null),
            'approved_by' => $status === 'approved' ? ($post->approved_by ?? $by ?? auth()->user()?->name) : ($keepsApproval ? $post->approved_by : null),
            'published_at' => $status === 'published' ? now() : null,
        ])->save();

        // Saiu de "agendado" (inclusive publicado à mão): cancela a publicação automática (o que já saiu fica registrado).
        if ($status !== 'scheduled') {
            $post->forceFill(['auto_publish' => false])->save();
            SocialPublication::where('post_id', $post->id)->where('status', '!=', 'done')->delete();
        }

        $post->log("Situação: {$from} → ".SocialOptions::STATUSES[$status].'.', 'system', $by);
    }

    /** Avisa responsável e criador do conteúdo (menos quem está agindo). */
    public function notify(SocialPost $post, string $title): void
    {
        $assignee = $post->assignee_id ? Membership::whereKey($post->assignee_id)->value('user_id') : null;

        collect([$assignee, $post->created_by])->filter()->unique()->reject(fn ($id) => $id === auth()->id())
            ->filter(fn ($id) => Membership::where('user_id', $id)->where('is_active', true)->exists())
            ->each(fn ($id) => Notice::create(['user_id' => $id, 'title' => mb_substr($title, 0, 255), 'link' => "/social?post={$post->id}"]));
    }
}
