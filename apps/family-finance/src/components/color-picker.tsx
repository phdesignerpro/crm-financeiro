"use client";
import { useState } from "react";
import { CARD_PRESETS, safeColor } from "@/domain/card-colors";

/** Escolha de cor: atalhos com cores de bancos + seletor livre. Envia o valor em `name`. */
export function ColorPicker({ name = "color", defaultValue }: { name?: string; defaultValue?: string }) {
  const [color, setColor] = useState(safeColor(defaultValue));
  return (
    <fieldset className="grid gap-2">
      <legend className="lbl">Cor do cartão</legend>
      <input type="hidden" name={name} value={color} />
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Cores de bancos">
        {CARD_PRESETS.map((p) => (
          <button key={p.color} type="button" role="radio" aria-checked={color === p.color} aria-label={p.name} title={p.name} onClick={() => setColor(p.color)}
            className="size-8 rounded-full border border-line" style={{ background: p.color, outline: color === p.color ? "2px solid var(--ink)" : "none", outlineOffset: 2 }} />
        ))}
        <label className="flex items-center gap-2 text-xs text-muted">Outra<input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="size-8 cursor-pointer rounded border border-line bg-transparent p-0" aria-label="Escolher outra cor" /></label>
      </div>
    </fieldset>
  );
}
