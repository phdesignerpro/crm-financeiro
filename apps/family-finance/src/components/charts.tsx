"use client";
import { useEffect, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/domain/money";

// Cores vêm dos tokens do tema (claro/escuro mudam sozinhos).
const GRID = "var(--line)", AXIS = "var(--muted)";
export const PALETTE = ["var(--accent)", "var(--good)", "var(--warn)", "var(--brass)", "var(--bad)", "var(--mb)", "var(--info)", "var(--muted)"];

const compact = (cents: number) => {
  const v = cents / 100, a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(".", ",")} mi`;
  if (a >= 1_000) return `${(v / 1_000).toFixed(a >= 10_000 ? 0 : 1).replace(".", ",")} mil`;
  return String(Math.round(v));
};

/** Recharts precisa do DOM: não renderiza no servidor. */
function Frame({ height, children, label }: { height: number; children: React.ReactElement; label: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={label}>
      {mounted && <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>}
    </div>
  );
}

type TipProps = { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { fill?: string } }[]; label?: string };
function Tip({ active, payload, label }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      {label && <p className="mb-1 font-medium">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} aria-hidden />
          <span>{p.name}</span><span className="ml-auto pl-3 font-medium text-ink">{formatBRL(p.value ?? 0)}</span>
        </p>
      ))}
    </div>
  );
}

export function IncomeExpenseChart({ data, height = 240 }: { data: { label: string; income: number; expense: number }[]; height?: number }) {
  return (
    <Frame height={height} label="Gráfico de receitas e despesas dos últimos meses">
      <BarChart data={data} barGap={3} margin={{ left: -8, right: 4, top: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} />
        <YAxis stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} tickFormatter={compact} width={56} />
        <Tooltip content={<Tip />} cursor={{ fill: GRID, opacity: 0.4 }} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Bar isAnimationActive={false} dataKey="income" name="Receitas" fill="var(--good)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar isAnimationActive={false} dataKey="expense" name="Despesas" fill="var(--bad)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </Frame>
  );
}

/** Barras de uma série só (ex.: faturas por mês de vencimento). */
export function SimpleBars({ data, name = "Valor", height = 220, color = "var(--accent)" }: { data: { label: string; value: number }[]; name?: string; height?: number; color?: string }) {
  return (
    <Frame height={height} label={`Gráfico de ${name.toLowerCase()} por mês`}>
      <BarChart data={data} margin={{ left: -8, right: 4, top: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} />
        <YAxis stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} tickFormatter={compact} width={56} />
        <Tooltip content={<Tip />} cursor={{ fill: GRID, opacity: 0.4 }} />
        <Bar isAnimationActive={false} dataKey="value" name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </Frame>
  );
}

/** Rosca com o total no centro e legenda em texto (valor e %) embaixo: a cor nunca é a única forma de ler. */
export function DonutChart({ data, total, centerLabel }: { data: { label: string; value: number }[]; total: number; centerLabel?: string }) {
  if (total <= 0) return null;
  return (
    <div className="grid gap-3">
      <div className="relative mx-auto w-full max-w-[220px]">
        <Frame height={200} label={`Gastos por categoria. Maior: ${data[0]?.label ?? ""}, ${data[0] ? Math.round((data[0].value / total) * 100) : 0}%`}>
          <PieChart>
            <Pie isAnimationActive={false} data={data} dataKey="value" nameKey="label" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none">
              {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Pie>
            <Tooltip content={<Tip />} />
          </PieChart>
        </Frame>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <div className="text-[15px] font-semibold tracking-tight">{formatBRL(total)}</div>
          {centerLabel && <div className="text-[11px] text-muted">{centerLabel}</div>}
        </div>
      </div>
      <ul className="grid gap-1.5 text-xs">
        {data.map((d, i) => (
          <li key={d.label + i} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{d.label}</span>
            <span className="text-muted">{formatBRL(d.value)}</span>
            <span className="w-9 text-right font-semibold">{Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TrendChart({ data, name, height = 200 }: { data: { label: string; value: number }[]; name: string; height?: number }) {
  return (
    <Frame height={height} label={`Evolução: ${name}`}>
      <AreaChart data={data} margin={{ left: -8, right: 4, top: 4 }}>
        <defs><linearGradient id="trend" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} />
        <YAxis stroke={AXIS} tickLine={false} axisLine={false} fontSize={11} tickFormatter={compact} width={56} />
        <Tooltip content={<Tip />} />
        <Area isAnimationActive={false} type="monotone" dataKey="value" name={name} stroke="var(--accent)" strokeWidth={2} fill="url(#trend)" />
      </AreaChart>
    </Frame>
  );
}
