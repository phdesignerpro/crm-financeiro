"use client";

import { Trash2 } from "lucide-react";

/** Botão de exclusão com confirmação. `action` é uma server action já ligada ao id. */
export function ConfirmDelete({ action, label, message }: { action: () => Promise<void>; label: string; message: string }) {
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      <button className="btn ghost sm flex items-center gap-1.5" style={{ color: "var(--bad)", borderColor: "var(--bad)" }}>
        <Trash2 size={14} aria-hidden /> {label}
      </button>
    </form>
  );
}
