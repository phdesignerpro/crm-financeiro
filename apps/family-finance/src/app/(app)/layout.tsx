import Link from "next/link";
import { SetupNeeded } from "@/components/setup-needed";
import { ThemeToggle } from "@/components/theme-toggle";
import { isConfigured } from "@/lib/env";
import { signOut } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

const NAV = [
  { href: "/inicio", label: "Início" },
  { href: "/lancamentos", label: "Lançamentos" },
  { href: "/renda", label: "Renda" },
  { href: "/orcamento", label: "Orçamento" },
  { href: "/categorias", label: "Categorias" },
  { href: "/importar", label: "Importar" },
  { href: "/notas", label: "Notas" },
  { href: "/assistente", label: "Assistente" },
  { href: "/metas", label: "Metas" },
  { href: "/patrimonio", label: "Patrimônio" },
  { href: "/cartoes", label: "Cartões" },
  { href: "/contas", label: "Contas" },
  { href: "/familia", label: "Família" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isConfigured) return <SetupNeeded />;
  const ctx = await getContext();
  return (
    <div className="mx-auto grid max-w-5xl gap-4 px-4 pb-10 md:grid-cols-[13rem_1fr]">
      <header className="col-span-full flex items-center gap-3 pt-[max(.75rem,env(safe-area-inset-top))]">
        <div className="av" style={{ background: "var(--accent)", color: "var(--accent-ink)", fontFamily: "var(--font-display)" }}>PH</div>
        <div className="leading-tight"><div className="font-bold">PH Family Finance</div><div className="text-xs text-muted">{ctx.household.name}</div></div>
        <div className="flex-1" />
        <ThemeToggle />
        <form action={signOut}><button className="btn ghost sm">Sair</button></form>
      </header>
      <nav aria-label="Principal" className="flex gap-2 overflow-x-auto md:flex-col">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-xl px-3 py-2 font-semibold text-muted hover:bg-surface2 hover:text-accent">{n.label}</Link>
        ))}
      </nav>
      <main>{children}</main>
    </div>
  );
}
