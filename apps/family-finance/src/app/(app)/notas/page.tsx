import { ReceiptCapture } from "@/components/receipt-capture";
import { formatDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { isAiConfigured, RECEIPT_MONTHLY_LIMIT } from "@/lib/ai-env";
import { getAccounts, getCards, getCategories, partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { deleteReceipt } from "@/modules/receipts/actions";
import { getMonthlyUsage, getReceipts } from "@/modules/receipts/queries";

export const metadata = { title: "Notas" };

export default async function Notas({ searchParams }: { searchParams: Promise<{ apagada?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const [accounts, cards, cats, receipts, used] = await Promise.all([
    getAccounts(ctx.household.id), getCards(ctx.household.id), getCategories(ctx.household.id), getReceipts(ctx.household.id), getMonthlyUsage(),
  ]);
  const sources = [
    ...accounts.filter((a) => a.ownerId === ctx.userId).map((a) => ({ value: `acc:${a.id}`, label: a.name, card: false })),
    ...cards.filter((c) => c.ownerId === ctx.userId).map((c) => ({ value: `card:${c.id}`, label: c.name, card: true })),
  ];
  return (
    <div className="grid gap-4">
      <div><h1 className="font-display text-3xl font-semibold">Notas fiscais</h1>
        <p className="text-muted">Fotografe a nota: a IA lê, você confere, e a compra é vinculada ao lançamento que já existe (ou criada).</p></div>
      {sp.apagada && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Nota apagada. O lançamento continua.</p>}
      {sources.length === 0
        ? <p className="card text-muted">Cadastre uma <a className="text-accent underline" href="/contas">conta</a> sua para registrar compras.</p>
        : <ReceiptCapture enabled={isAiConfigured} sources={sources} cats={cats.filter((c) => c.kind === "expense").map((c) => ({ id: c.id, label: c.label }))}
            partnerName={partnerOf(ctx)?.display_name ?? null} used={used} limit={RECEIPT_MONTHLY_LIMIT} />}
      {receipts.length > 0 && (
        <section className="card grid gap-2">
          <h2 className="font-bold">Notas registradas</h2>
          <ul className="grid gap-3">
            {receipts.map((r) => (
              <li key={r.id} className="grid gap-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><b>{r.merchant}</b> <span className="text-muted">· {formatDate(r.date)}</span></span>
                  <span className="flex items-center gap-2"><b>{formatBRL(r.total)}</b>
                    <form action={deleteReceipt.bind(null, r.id)}><button className="btn ghost sm">Apagar nota</button></form></span>
                </div>
                {r.items.length > 0 && <details><summary className="cursor-pointer text-xs text-muted">{r.items.length} item(ns)</summary>
                  <ul className="mt-1 grid gap-0.5 text-xs">{r.items.map((i, k) => <li key={k} className="flex justify-between gap-3"><span>{i.description}</span><span>{i.amount === null ? "—" : formatBRL(i.amount)}</span></li>)}</ul></details>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">As notas são privadas: só você vê os itens, mesmo nos lançamentos da família. Apagar a nota não apaga o lançamento.</p>
        </section>
      )}
    </div>
  );
}
