"use client";

/** Botão de excluir com confirmação. Parcelas pedem um aviso mais forte. */
export function DeleteButton({ label, installment }: { label: string; installment: boolean }) {
  const msg = installment
    ? `“${label}” é uma PARCELA. Excluir remove só esta parcela; as outras continuam. Excluir mesmo?\n\nVocê poderá desfazer logo em seguida.`
    : `Excluir “${label}”?\n\nVocê poderá desfazer logo em seguida.`;
  return (
    <button className="btn ghost sm" aria-label={`Excluir ${label}`} onClick={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}>✕</button>
  );
}
