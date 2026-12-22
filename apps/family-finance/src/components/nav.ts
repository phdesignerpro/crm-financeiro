import {
  ArrowLeftRight, CreditCard, BarChart3, DatabaseBackup, LayoutDashboard, Lightbulb, LineChart, Receipt, ShieldCheck, Sparkles, Tags, Target, TrendingUp, Upload, Users, Wallet, type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { title: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  { title: "Dia a dia", items: [
    { href: "/inicio", label: "Início", icon: LayoutDashboard },
    { href: "/lancamentos", label: "Lançamentos", icon: ArrowLeftRight },
    { href: "/renda", label: "Renda", icon: TrendingUp },
    { href: "/cartoes", label: "Cartões", icon: CreditCard },
    { href: "/contas", label: "Contas", icon: Wallet },
    { href: "/importar", label: "Importar", icon: Upload },
    { href: "/notas", label: "Notas", icon: Receipt },
  ] },
  { title: "Planejamento", items: [
    { href: "/metas", label: "Metas", icon: Target },
    { href: "/reserva", label: "Reserva", icon: ShieldCheck },
    { href: "/investimentos", label: "Investimentos", icon: LineChart },
    { href: "/relatorios", label: "Relatórios", icon: BarChart3 },
    { href: "/insights", label: "Insights", icon: Lightbulb },
    { href: "/assistente", label: "Assistente", icon: Sparkles },
    { href: "/categorias", label: "Categorias", icon: Tags },
  ] },
  { title: "Núcleo", items: [{ href: "/familia", label: "Família", icon: Users }, { href: "/backup", label: "Backup", icon: DatabaseBackup }] },
];
export const ALL_NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
export const MOBILE_TABS: NavItem[] = ["/inicio", "/lancamentos", "/cartoes"].map((h) => ALL_NAV.find((n) => n.href === h)!);
export const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
