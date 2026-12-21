import { darken, safeColor, textOn } from "@/domain/card-colors";

/** Frente do cartão na cor escolhida. O texto troca entre claro e escuro conforme o contraste. */
export function CardFace({ name, color, subtitle, children, className = "" }: { name: string; color: string | null; subtitle?: string; children?: React.ReactNode; className?: string }) {
  const c = safeColor(color), fg = textOn(c);
  return (
    <div className={`rounded-[1.125rem] p-4 ${className}`} style={{ background: `linear-gradient(135deg, ${c} 0%, ${c} 55%, ${darken(c, fg === "#111111" ? 0.1 : 0.28)} 100%)`, color: fg }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="truncate text-base font-semibold">{name}</div>{subtitle && <div className="text-xs opacity-80">{subtitle}</div>}</div>
        <span className="text-xs font-semibold opacity-80" aria-hidden>CRÉDITO</span>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
