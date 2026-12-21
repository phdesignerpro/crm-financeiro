"use client";

/** Botão de envio de formulário com confirmação do navegador. */
export function ConfirmButton({ message, children, className = "btn ghost sm", label }: { message: string; children: React.ReactNode; className?: string; label?: string }) {
  return <button className={className} aria-label={label} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}
