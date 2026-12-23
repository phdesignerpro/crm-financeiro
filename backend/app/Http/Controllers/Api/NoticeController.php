<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notice;
use Illuminate\Http\Request;

/** Avisos da própria pessoa; não exigem permissão além de pertencer à organização. */
class NoticeController extends Controller
{
    public function index(Request $request)
    {
        $mine = fn () => Notice::where('user_id', $request->user()->id);

        return [
            'unread' => $mine()->whereNull('read_at')->count(),
            'items' => $mine()->latest('id')->limit(20)->get()->map(fn (Notice $n) => $n->only('id', 'title', 'link') + [
                'read' => $n->read_at !== null, 'created_at' => $n->created_at->toIso8601String(),
            ]),
        ];
    }

    public function read(Request $request)
    {
        Notice::where('user_id', $request->user()->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->noContent();
    }
}
