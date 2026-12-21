"use client";
import { Trash2 } from "lucide-react";

/** Botão de excluir com confirmação. Parcelas pedem um aviso mais forte. */
export function DeleteButton({ label, installment }: { label: string; installment: boolean }) {
  const msg = installment
    ? `“${label}” é uma PARCELA. Excluir remove só esta parcela; as outras continuam. Excluir mesmo?\n\nVocê poderá desfazer logo em seguida.`
    : `Excluir “${label}”?\n\nVocê poderá desfazer logo em seguida.`;
  return (
    <button className="iconbtn danger" aria-label={`Excluir ${label}`} title="Excluir" onClick={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}><Trash2 size={17} aria-hidden /></button>
  );
}
