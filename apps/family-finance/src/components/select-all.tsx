"use client";

/** Marca/desmarca todos os lançamentos da lista para a troca de categoria em lote. */
export function SelectAll() {
  return (
    <button type="button" className="chip min-h-9 px-3" onClick={() => {
      const boxes = [...document.querySelectorAll<HTMLInputElement>("input[name=ids][form=bulk-cat]")];
      const all = boxes.length > 0 && boxes.every((b) => b.checked);
      for (const b of boxes) b.checked = !all;
    }}>Marcar / desmarcar todos</button>
  );
}
