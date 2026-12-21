"use client";

import { useActionState } from "react";
import { askAssistant, saveCategoryClasses } from "@/modules/assistant/actions";

export function AssistantChat({ view, period, disabledReason, used, limit }: { view: string; period: number; disabledReason: string | null; used: number; limit: number }) {
  const [s, run, pending] = useActionState(askAssistant, null);
  return (
    <form action={run} className="grid gap-3">
      <input type="hidden" name="v" value={view} /><input type="hidden" name="p" value={period} />
      <div className="flex flex-wrap gap-2">
        {[["resumo", "Resumo comentado"], ["cortar", "Onde posso cortar?"], ["investir", "Posso investir?"]].map(([k, l]) => (
          <button key={k} name="quick" value={k} className="chip min-h-9 px-3" disabled={pending || disabledReason !== null}>{l}</button>
        ))}
      </div>
      <label className="lbl" htmlFor="as-q">Ou pergunte com suas palavras
        <textarea id="as-q" name="question" rows={2} maxLength={400} defaultValue={s?.question && !s.answer ? s.question : ""} placeholder="Ex.: estou gastando demais com delivery? Dá para eu juntar R$ 10 mil em 1 ano?" className="field" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending || disabledReason !== null}>{pending ? "Analisando…" : "Perguntar"}</button>
        <span className="text-xs text-muted">{used} de {limit} perguntas usadas neste mês</span>
      </div>
      {disabledReason && <p className="note">{disabledReason}</p>}
      {s?.error && <div role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">{s.error}</div>}
      {s?.answer && (
        <div role="status" className="grid gap-2 rounded-xl border border-line bg-surface2 p-4">
          <div className="text-xs font-semibold text-muted">Você perguntou: {s.question}</div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed">{s.answer}</div>
          <div className="text-xs text-muted">Resposta gerada por IA a partir dos números acima. Pode errar: confira nos dados. Não é recomendação individual de investimento.</div>
        </div>
      )}
    </form>
  );
}

export function ClassForm({ rows }: { rows: { id: string; name: string; cls: string; custom: boolean; defaultLabel: string }[] }) {
  const [s, run, pending] = useActionState(saveCategoryClasses, null);
  return (
    <form action={run} className="grid gap-3">
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-sm">
            <label htmlFor={`cls_${r.id}`} className="flex-1 font-semibold">{r.name}</label>
            <select id={`cls_${r.id}`} name={`cls_${r.id}`} defaultValue={r.custom ? r.cls : "auto"} className="field !w-auto">
              <option value="auto">Padrão do app ({r.defaultLabel})</option>
              <option value="essential">Essencial</option><option value="flexible">Flexível</option><option value="superfluous">Supérfluo</option>
            </select>
          </li>
        ))}
      </ul>
      {s?.error && <div role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">{s.error}</div>}
      {s?.answer && <div role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">{s.answer}</div>}
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar classificação"}</button>
    </form>
  );
}
