import { Trash2 } from "lucide-react";
import Link from "next/link";
import { Tile } from "@/components/dash-bits";
import { AssetEditForm, AssetForm, AssetValueForm } from "@/components/wealth-forms";
import { TrendChart } from "@/components/charts";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { composition, historySeries, inWealthView, kindLabel, wealthTotals, type WealthView } from "@/domain/wealth";
import { getAccounts } from "@/modules/finance/queries";
import { partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { archiveAsset, deleteAssetValue } from "@/modules/wealth/actions";
import { getAssetHistory, getAssets, getAssetValues, getMyCardDebt, type AssetRow } from "@/modules/wealth/queries";

export const metadata = { title: "Patrimônio" };
const brlInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export default async function Patrimonio({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const partner = partnerOf(ctx);
  const view: WealthView = sp.v === "familia" ? "familia" : sp.v === "parceiro" && partner ? "parceiro" : "eu";
  const hid = ctx.household.id;
  const [assets, values, history, accounts, cardDebt] = await Promise.all([
    getAssets(hid), getAssetValues(hid), getAssetHistory(hid, 12), getAccounts(hid), getMyCardDebt(hid, ctx.userId, today),
  ]);
  const partnerId = partner?.user_id ?? null;
  const items = inWealthView(assets, view, ctx.userId, partnerId).map((a) => ({ ...a, id: a.id }));
  const t = wealthTotals(items);
  const owner = view === "eu" ? ctx.userId : view === "parceiro" ? partnerId : null;
  const accs = accounts.filter((a) => a.balance !== null && (owner === null || a.ownerId === owner));
  const cash = accs.reduce((s, a) => s + (a.balance ?? 0), 0);
  const hiddenAccounts = accounts.filter((a) => a.balance === null && (owner === null || a.ownerId === owner)).length;
  const cards = view === "parceiro" ? 0 : cardDebt;
  const net = cash + t.net - cards;
  const familyItems = view === "familia" ? [] : assets.filter((a) => a.scope === "family");
  const familyNet = wealthTotals(familyItems).net;
  const comp = composition(items);
  const series = historySeries(history, view, ctx.userId, partnerId);
  const valuesBy = new Map<string, typeof values>();
  for (const v of values) valuesBy.set(v.assetId, [...(valuesBy.get(v.assetId) ?? []), v]);
  const who = new Map(ctx.members.map((m) => [m.user_id, m.display_name]));
  const noValue = items.filter((i) => i.value === null && !i.masked).length;
  const link = (v: WealthView, label: string) => (
    <Link key={v} href={`/patrimonio?v=${v}`} aria-current={view === v ? "page" : undefined}
      className={`min-h-9 rounded-full px-4 py-1.5 text-sm font-semibold ${view === v ? "bg-accent text-accent-ink" : "text-muted"}`}>{label}</Link>
  );

  const row = (a: AssetRow) => {
    const canEdit = !a.masked && (a.scope === "family" || a.ownerId === ctx.userId);
    const isOwner = a.ownerId === ctx.userId;
    const title = a.name ?? `${a.class === "debt" ? "Dívida" : "Item"} de ${who.get(a.ownerId) ?? "membro"}`;
    const hist = valuesBy.get(a.id) ?? [];
    return (
      <li key={a.id} className="grid gap-2 border-t border-line py-3 first:border-t-0">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{title}</div>
            <div className="truncate text-xs text-muted">
              {a.masked ? "Detalhes não compartilhados" : kindLabel(a.kind)} · {a.value === null ? "sem valor informado" : `valor de ${formatDate(a.valueDate!)}`}
              {a.scope === "family" ? " · Família" : !isOwner ? ` · ${who.get(a.ownerId) ?? "membro"}` : ""}
              {isOwner && a.scope === "personal" && a.privacy !== "detail" ? ` · ${a.privacy === "hidden" ? "Oculto" : "Só o valor"}` : ""}
            </div>
          </div>
          <div className={`font-bold ${a.class === "debt" ? "text-bad" : ""}`}>{a.class === "debt" ? "−" : ""}{formatBRL(a.value ?? 0)}</div>
        </div>
        {canEdit && (
          <details className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold">Atualizar valor / editar</summary>
            <div className="mt-3 grid gap-4">
              <AssetValueForm assetId={a.id} today={today} current={a.value === null ? "0,00" : brlInput(a.value)} />
              {hist.length > 0 && (
                <ul className="grid text-sm">
                  {hist.map((v) => (
                    <li key={v.id} className="flex items-center gap-3 border-t border-line py-1.5 first:border-t-0">
                      <span className="flex-1">{formatDate(v.date)}{v.note ? ` · ${v.note}` : ""}</span><b>{formatBRL(v.value)}</b>
                      <form action={deleteAssetValue.bind(null, v.id)}><button className="iconbtn danger" title="Remover" aria-label={`Remover o valor de ${formatDate(v.date)}`}><Trash2 size={16} aria-hidden /></button></form>
                    </li>
                  ))}
                </ul>
              )}
              {isOwner && <AssetEditForm id={a.id} name={a.name ?? ""} privacy={a.privacy} family={a.scope === "family"} />}
              {isOwner && <form action={archiveAsset.bind(null, a.id, true)}><button className="btn ghost sm">Arquivar (deixa de somar)</button></form>}
            </div>
          </details>
        )}
      </li>
    );
  };

  const group = (cls: "asset" | "debt", title: string) => {
    const list = items.filter((i) => i.class === cls);
    return (
      <section className="card">
        <h2 className="mb-1 text-sm font-semibold">{title}</h2>
        {list.length === 0 ? <p className="text-sm text-muted">Nada cadastrado nesta visão.</p> : <ul className="grid">{list.map(row)}</ul>}
      </section>
    );
  };

  return (
    <div className="grid gap-4">
      <div><h1 className="page-title">Patrimônio</h1>
        <p className="text-muted">Contas + investimentos e bens − dívidas − fatura de cartão em aberto. Os valores de investimentos, bens e dívidas são os que você informa.</p></div>
      <div role="group" aria-label="Visão" className="inline-flex w-fit gap-0.5 rounded-full border border-line bg-surface p-0.5">
        {link("eu", "Eu")}{partner && link("parceiro", partner.display_name)}{link("familia", "Família")}
      </div>

      <section className="card grid gap-3" aria-label="Patrimônio líquido">
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile label="Patrimônio líquido" value={formatBRL(net)} tone={net >= 0 ? undefined : "bad"} sub="soma de tudo abaixo" />
          <Tile label="Investimentos e bens" value={formatBRL(t.assets)} tone="good" />
          <Tile label="Dívidas" value={formatBRL(t.debts)} tone={t.debts > 0 ? "bad" : undefined} />
        </div>
        <ul className="grid gap-1 text-sm">
          <li className="flex justify-between"><span className="text-muted">Saldo das contas ({accs.length})</span><b className={cash < 0 ? "text-bad" : ""}>{formatBRL(cash)}</b></li>
          <li className="flex justify-between"><span className="text-muted">Investimentos e bens</span><b>{formatBRL(t.assets)}</b></li>
          <li className="flex justify-between"><span className="text-muted">Dívidas cadastradas</span><b>−{formatBRL(t.debts)}</b></li>
          <li className="flex justify-between"><span className="text-muted">Fatura de cartão em aberto{view === "parceiro" ? " (não visível)" : ""}</span><b>−{formatBRL(cards)}</b></li>
        </ul>
        <p className="text-xs text-muted">
          {view === "eu" && familyItems.length > 0 && `Itens da família (${formatBRL(familyNet)} líquidos) não entram na visão Eu, para não serem contados duas vezes; veja na visão Família. `}
          {hiddenAccounts > 0 && `${hiddenAccounts} conta(s) sem saldo compartilhado ficam de fora. `}
          {view !== "eu" && "Cartões: só os seus são legíveis; a fatura do outro membro não entra. "}
          {noValue > 0 && `${noValue} item(ns) sem valor informado contam como zero.`}
        </p>
      </section>

      {comp.length > 0 && (
        <section className="card grid gap-2">
          <h2 className="text-sm font-semibold">Composição dos investimentos e bens</h2>
          <ul className="grid gap-2">
            {comp.map((c) => (
              <li key={c.kind} className="grid gap-1 text-sm">
                <div className="flex justify-between"><span>{c.label}</span><span><b>{formatBRL(c.value)}</b> · {c.pct.toLocaleString("pt-BR")}%</span></div>
                <div className="h-2 overflow-hidden rounded-full border border-line bg-surface2" role="img" aria-label={`${c.label}: ${c.pct}%`}><div className="h-full rounded-full bg-accent" style={{ width: `${c.pct}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {series.length > 1 && (
        <section className="card grid gap-2">
          <h2 className="text-sm font-semibold">Evolução (investimentos, bens e dívidas)</h2>
          <p className="text-xs text-muted">Valor no fim de cada mês, a partir dos valores que você registrou. Não inclui saldo de contas nem cartão.</p>
          <TrendChart name="Patrimônio registrado" data={series.map((p) => ({ label: `${MESES[Number(p.month.slice(5, 7)) - 1]}/${p.month.slice(2, 4)}`, value: p.net }))} />
          <details><summary className="cursor-pointer text-sm text-muted">Ver valores mês a mês</summary>
            <ul className="mt-2 grid gap-1.5">
              {series.map((p) => (
                <li key={p.month} className="flex items-center justify-between text-sm"><span className="text-muted">{MESES[Number(p.month.slice(5, 7)) - 1]}/{p.month.slice(2, 4)}</span><b>{formatBRL(p.net)}</b></li>
              ))}
            </ul></details>
        </section>
      )}

      {group("asset", "Investimentos e bens")}
      {group("debt", "Dívidas")}

      <section className="card grid gap-3">
        <h2 className="text-sm font-semibold">Cadastrar investimento, bem ou dívida</h2>
        <AssetForm today={today} partner={ctx.members.length > 1} />
      </section>
    </div>
  );
}
