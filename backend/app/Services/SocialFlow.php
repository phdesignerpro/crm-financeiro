<?php

namespace App\Services;

use App\Models\Membership;
use App\Models\Notice;
use App\Models\SocialPost;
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
            'approved_at' => $status === 'approved' ? now() : ($keepsApproval ? $post->approved_at : null),
            'approved_by' => $status === 'approved' ? ($by ?? auth()->user()?->name) : ($keepsApproval ? $post->approved_by : null),
            'published_at' => $status === 'published' ? now() : null,
        ])->save();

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
