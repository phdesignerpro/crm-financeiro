"use client";
import { InstallApp } from "@/components/pwa";
import { LogOut, Menu, MoreHorizontal, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { isActive, MOBILE_TABS, NAV_GROUPS } from "@/components/nav";

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="grid gap-4" aria-label="Principal">
      {NAV_GROUPS.map((g) => (
        <div key={g.title} className="grid gap-0.5">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{g.title}</p>
          {g.items.map((n) => {
            const active = isActive(path, n.href);
            return (
              <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="navlink">
                <n.icon size={17} strokeWidth={active ? 2.2 : 1.8} aria-hidden />{n.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Logo({ household }: { household: string }) {
  return (
    <Link href="/inicio" className="flex items-center gap-2.5 px-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-accent-ink">PH</span>
      <span className="leading-tight"><span className="block text-[15px] font-semibold tracking-tight">Family Finance</span><span className="block max-w-36 truncate text-xs text-muted">{household}</span></span>
    </Link>
  );
}

export function AppShell({ household, displayName, signOut, children }: { household: string; displayName: string; signOut: () => Promise<void>; children: ReactNode }) {
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  const logout = (
    <form action={signOut}><button className="iconbtn" aria-label="Sair" title={`Sair (${displayName})`}><LogOut size={18} aria-hidden /></button></form>
  );

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface py-5 lg:flex">
        <Logo household={household} />
        <div className="mt-6 flex-1 overflow-y-auto px-3"><NavList /></div>
        <InstallApp className="mx-3 mt-3" />
        <div className="mx-3 mt-3 rounded-lg bg-surface2 p-3 text-xs text-muted">Olá, <b className="text-ink">{displayName}</b></div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/45" onClick={() => setDrawer(false)} />
          <div className="animate-in absolute inset-y-0 left-0 flex w-72 flex-col bg-surface py-5 shadow-xl">
            <div className="flex items-center justify-between pr-3"><Logo household={household} />
              <button className="iconbtn" aria-label="Fechar menu" onClick={() => setDrawer(false)}><X size={20} aria-hidden /></button></div>
            <div className="mt-6 flex-1 overflow-y-auto px-3"><NavList onNavigate={() => setDrawer(false)} /></div>
            <InstallApp className="mx-3 mt-3" />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur lg:px-8">
          <div className="flex items-center gap-2">
            <button className="iconbtn lg:hidden" aria-label="Abrir menu" onClick={() => setDrawer(true)}><Menu size={20} aria-hidden /></button>
            <span className="text-sm font-semibold lg:hidden">Family Finance</span>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/lancamentos/novo" className="btn sm mr-1 hidden lg:inline-flex"><Plus size={15} aria-hidden />Novo lançamento</Link>
            <ThemeToggle />
            {logout}
          </div>
        </header>
        <main className="animate-in mx-auto grid max-w-[1200px] gap-4 px-4 py-6 pb-28 lg:px-8 lg:pb-10">{children}</main>
      </div>

      <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-line bg-surface/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {MOBILE_TABS.slice(0, 2).map((n) => <Tab key={n.href} n={n} path={path} />)}
        <div className="flex justify-center"><Link href="/lancamentos/novo" aria-label="Novo lançamento" className="-mt-5 flex size-12 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg"><Plus size={24} aria-hidden /></Link></div>
        {MOBILE_TABS.slice(2).map((n) => <Tab key={n.href} n={n} path={path} />)}
        <button type="button" onClick={() => setDrawer(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted"><MoreHorizontal size={20} aria-hidden />Mais</button>
      </nav>
    </div>
  );
}

function Tab({ n, path }: { n: (typeof MOBILE_TABS)[number]; path: string }) {
  const active = isActive(path, n.href);
  return (
    <Link href={n.href} aria-current={active ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-accent" : "text-muted"}`}>
      <n.icon size={20} aria-hidden />{n.label}
    </Link>
  );
}
