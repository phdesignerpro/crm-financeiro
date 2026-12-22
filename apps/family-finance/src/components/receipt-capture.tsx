"use client";

import { DateInput } from "@/components/date-input";
import { useState, useTransition } from "react";
import { formatDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { analyzeReceipt, confirmReceipt } from "@/modules/receipts/actions";
import type { ReceiptState } from "@/modules/receipts/types";

type Opt = { id: string; label: string };
type Src = { value: string; label: string; card: boolean };
type Props = { enabled: boolean; sources: Src[]; cats: Opt[]; partnerName: string | null; used: number; limit: number };

const MAX_EDGE = 1600;
/** Reduz a foto no aparelho antes de enviar: menos dados, leitura mais barata e mais rápida. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.85));
}

export function ReceiptCapture(props: Props) {
  const [state, setState] = useState<ReceiptState>(null);
  const [pending, start] = useTransition();
  const [localError, setLocalError] = useState<string | null>(null);

  if (!props.enabled) {
    return <p className="note">A leitura por IA não está ativada neste servidor (falta a chave <code>ANTHROPIC_API_KEY</code>). Enquanto isso, lance as compras em <a className="underline" href="/lancamentos/novo">Novo lançamento</a>.</p>;
  }
  if (state?.step === "done") {
    return (
      <section className="card grid gap-2" role="status">
        <h2 className="text-sm font-semibold">{state.linked ? "Nota vinculada ao lançamento" : "Lançamento criado a partir da nota"}</h2>
        <p>{state.merchant} foi registrada.</p>
        <div className="flex gap-2"><button className="btn sm" onClick={() => setState(null)}>Ler outra nota</button><a className="btn ghost sm" href="/lancamentos">Ver lançamentos</a></div>
      </section>
    );
  }
  return (
    <div className="grid gap-3">
      {(localError || state?.step === "error") && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">{localError ?? (state?.step === "error" ? state.error : "")}</p>}
      {state?.step !== "review" && (
        <section className="card grid gap-2">
          <label className="lbl" htmlFor="photo">Foto da nota ou do comprovante
            <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" className="field" disabled={pending}
              onChange={(e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                setLocalError(null);
                start(async () => {
                  let blob: Blob;
                  try { blob = await shrink(f); } catch { setLocalError("Não consegui abrir esta imagem. Use JPEG, PNG ou WebP."); return; }
                  const fd = new FormData(); fd.set("file", blob, "nota.jpg");
                  setState(await analyzeReceipt(fd));
                });
              }} />
          </label>
          {pending && <p role="status" className="text-sm text-muted">Lendo a nota…</p>}
          <p className="text-xs text-muted">
            Leituras neste mês: <b className="text-ink">{props.used} de {props.limit}</b>. A foto é reduzida no seu aparelho e enviada ao provedor de IA (Anthropic) só para ler os dados; <b>não é guardada por nós</b>, ficam apenas os dados lidos. Você confere tudo antes de salvar.
          </p>
        </section>
      )}
      {state?.step === "review" && <Review state={state} {...props} pending={pending} onCancel={() => setState(null)}
        onSubmit={(payload) => start(async () => {
          const r = await confirmReceipt(JSON.stringify(payload));
          if (r?.step === "error") setLocalError(r.error); else { setLocalError(null); setState(r); }
        })} />}
    </div>
  );
}

function Review({ state, sources, cats, partnerName, pending, onCancel, onSubmit }: Props & {
  state: Extract<ReceiptState, { step: "review" }>; pending: boolean; onCancel: () => void; onSubmit: (p: Record<string, unknown>) => void;
}) {
  const [merchant, setMerchant] = useState(state.merchant);
  const [date, setDate] = useState(state.date ?? "");
  const [total, setTotal] = useState(state.total === null ? "" : (state.total / 100).toFixed(2).replace(".", ","));
  const [categoryId, setCategoryId] = useState("");
  const firstCard = sources.find((s) => s.card)?.value, firstAcc = sources.find((s) => !s.card)?.value;
  const [source, setSource] = useState((state.payment === "credit" ? firstCard : firstAcc) ?? sources[0]?.value ?? "");
  const [scope, setScope] = useState<"personal" | "family">("personal");
  const [privacy, setPrivacy] = useState<"detail" | "totals_only" | "hidden">("detail");
  const [share, setShare] = useState(50);
  const [choice, setChoice] = useState<string>(state.matches[0]?.id ?? "new");
  const linking = choice !== "new";
  const sum = state.items.reduce((s, i) => s + (i.amount ?? 0), 0);
  return (
    <section className="card grid gap-3">
      <h2 className="text-sm font-semibold">Confira o que foi lido</h2>
      {state.warnings.map((w) => <p key={w} className="note">{w}</p>)}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl">Estabelecimento<input className="field" value={merchant} maxLength={120} onChange={(e) => setMerchant(e.target.value)} /></label>
        <label className="lbl">Data<DateInput value={date} onChange={setDate} /></label>
        <label className="lbl">Valor total (R$)<input className="field" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
        <label className="lbl">Categoria<select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Sem categoria</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      </div>
      {state.items.length > 0 && (
        <details><summary className="cursor-pointer text-sm font-semibold">{state.items.length} item(ns) lidos · soma {formatBRL(sum)}</summary>
          <ul className="mt-2 grid gap-1 text-sm">{state.items.map((i, k) => <li key={k} className="flex justify-between gap-3"><span>{i.description}</span><span>{i.amount === null ? "—" : formatBRL(i.amount)}</span></li>)}</ul></details>
      )}
      <fieldset className="grid gap-2">
        <legend className="lbl">O que fazer com esta compra</legend>
        {state.matches.map((m) => (
          <label key={m.id} className="flex items-start gap-2 rounded-xl border border-line p-2 text-sm">
            <input type="radio" name="choice" checked={choice === m.id} onChange={() => setChoice(m.id)} className="mt-1" />
            <span><b>Vincular ao lançamento existente</b><br />{m.description} · {formatDate(m.date)} · {formatBRL(m.amount)}<br /><span className="text-xs text-muted">Não cria lançamento novo: evita contar a compra duas vezes. Só completa a categoria se faltava.</span></span>
          </label>
        ))}
        <label className="flex items-start gap-2 rounded-xl border border-line p-2 text-sm">
          <input type="radio" name="choice" checked={choice === "new"} onChange={() => setChoice("new")} className="mt-1" />
          <span><b>Criar um lançamento novo</b>{state.matches.length > 0 && <><br /><span className="text-xs text-muted">Só se for outra compra: já existe um lançamento parecido.</span></>}</span>
        </label>
      </fieldset>
      {!linking && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="lbl">Pago com<select className="field" value={source} onChange={(e) => setSource(e.target.value)}>
            <optgroup label="Contas">{sources.filter((s) => !s.card).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</optgroup>
            {sources.some((s) => s.card) && <optgroup label="Cartões">{sources.filter((s) => s.card).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</optgroup>}
          </select></label>
          <label className="lbl">Pertence a<select className="field" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}><option value="personal">Só a mim</option><option value="family">Família</option></select></label>
          {scope === "personal" ? (
            <label className="lbl">Privacidade<select className="field" value={privacy} onChange={(e) => setPrivacy(e.target.value as typeof privacy)}><option value="detail">Detalhado</option><option value="totals_only">Só o total</option><option value="hidden">Oculto</option></select></label>
          ) : (
            <label className="lbl">Divisão: {share}% você{partnerName ? ` / ${100 - share}% ${partnerName}` : ""}<input type="range" min={0} max={100} step={5} value={share} disabled={!partnerName} onChange={(e) => setShare(Number(e.target.value))} className="accent-[var(--accent)]" /></label>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <button className="btn" disabled={pending || !merchant.trim() || !date || !total} onClick={() => onSubmit({
          sha: state.sha, model: state.model, merchant, date, total, categoryId: categoryId || null, items: state.items,
          mode: linking ? "link" : "create", transactionId: linking ? choice : null, source: linking ? null : source, scope, privacy, myShare: share,
        })}>{pending ? "Salvando…" : linking ? "Vincular nota" : "Criar lançamento"}</button>
        <button className="btn ghost" onClick={onCancel}>Cancelar</button>
      </div>
      <p className="text-xs text-muted">Leituras neste mês: {state.usage.used} de {state.usage.limit}.</p>
    </section>
  );
}
