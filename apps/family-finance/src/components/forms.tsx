"use client";

import { useActionState } from "react";
import type { FormState } from "@/modules/household/actions";

type Action = (s: FormState, fd: FormData) => Promise<FormState>;

export function Msg({ s }: { s: FormState }) {
  if (!s) return null;
  return (
    <div role={s.error ? "alert" : "status"} className={`rounded-xl border px-3 py-2 text-sm ${s.error ? "border-bad text-bad" : "border-good text-good"}`}>
      {s.error ?? s.ok}
      {s.link && <input readOnly value={s.link} aria-label="Link do convite" onFocus={(e) => e.currentTarget.select()} className="field mt-2 w-full text-ink" />}
    </div>
  );
}

export function AuthForm({ action, mode, next }: { action: Action; mode: "in" | "up"; next: string }) {
  const [s, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="grid gap-3">
      <input type="hidden" name="next" value={next} />
      {mode === "up" && (
        <label className="lbl" htmlFor="name">Seu nome
          <input id="name" name="name" autoComplete="name" required className="field" />
        </label>
      )}
      <label className="lbl" htmlFor="email">E-mail
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
      </label>
      <label className="lbl" htmlFor="password">Senha {mode === "up" && <span className="font-normal">(mínimo 10 caracteres)</span>}
        <input id="password" name="password" type="password" minLength={mode === "up" ? 10 : undefined} autoComplete={mode === "up" ? "new-password" : "current-password"} required className="field" />
      </label>
      <Msg s={s} />
      <button className="btn" disabled={pending}>{pending ? "Aguarde…" : mode === "in" ? "Entrar" : "Criar conta"}</button>
    </form>
  );
}

export function SimpleForm({ action, label, field, placeholder, type = "text", button }: {
  action: Action; label: string; field: string; placeholder?: string; type?: string; button: string;
}) {
  const [s, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor={field}>{label}
        <input id={field} name={field} type={type} placeholder={placeholder} required className="field" />
      </label>
      <Msg s={s} />
      <button className="btn" disabled={pending}>{pending ? "Aguarde…" : button}</button>
    </form>
  );
}
