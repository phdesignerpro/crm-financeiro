"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { splitEqual } from "@/domain/consolidation";
import { findHeaderIndex, guessMapping, mapCsvRows, parseCsvText, type Mapping } from "@/domain/import/csv";
import { assignKeys, cleanDescription, reviewItems, type HistoryRow } from "@/domain/import/dedupe";
import { parseOfx } from "@/domain/import/ofx";
import { decodeBytes } from "@/domain/import/parse-values";
import { closingBefore, expandInstallments } from "@/domain/import/installments";
import { parseInvoiceText, type InvoiceInfo } from "@/domain/import/pdf-invoice";
import { MAX_BYTES, MAX_PDF_BYTES, MAX_ROWS, type ParseResult } from "@/domain/import/types";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/modules/household/context";
import { getAccounts, getCards, getCategories, getRangeRows, shiftMonth } from "@/modules/finance/queries";
import { isPlausibleIso, todayInSP } from "@/domain/dates";
import { AI_API_KEY, AI_MISSING_KEY_TEXT, AI_PROVIDER, INVOICE_MODEL, INVOICE_MONTHLY_LIMIT, isAiConfigured } from "@/lib/ai-env";
import { describeAiError } from "@/modules/receipts/ai";
import { extractPdfPages } from "./pdf";
import { INVOICE_AI_FAILURE_TEXT, readInvoiceWithAi } from "./pdf-ai";
import type { ImportState, Meta } from "./types";

const err = (error: string): ImportState => ({ step: "error", error });
const sha256 = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
const targetRe = /^(acc|card):[0-9a-f-]{36}$/;

/** Só contas e cartões do próprio usuário podem receber importação. */
async function resolveTarget(target: string) {
  if (!targetRe.test(target)) return null;
  const ctx = await getContext();
  const [kind, id] = target.split(":") as ["acc" | "card", string];
  if (kind === "acc") { const a = (await getAccounts(ctx.household.id)).find((x) => x.id === id && x.ownerId === ctx.userId); return a ? { kind: "account" as const, id, name: a.name } : null; }
  const c = (await getCards(ctx.household.id)).find((x) => x.id === id && x.ownerId === ctx.userId);
  return c ? { kind: "card" as const, id, name: c.name, terms: { closingDay: c.closingDay, dueDay: c.dueDay } } : null;
}

/** Plano B: lê a fatura por IA, com cota mensal e sem gastar a vaga se a chamada falhar. Devolve o texto normalizado ou o motivo. */
async function aiInvoiceText(pages: string[]): Promise<{ text: string | null; note: string | null }> {
  if (!isAiConfigured || !AI_PROVIDER) return { text: null, note: null };
  const ctx = await getContext();
  const supabase = await createClient();
  const { data: reservation, error: rErr } = await supabase.rpc("reserve_ai_call", {
    p_household: ctx.household.id, p_feature: "invoice_pdf", p_model: INVOICE_MODEL, p_limit: INVOICE_MONTHLY_LIMIT,
  });
  if (rErr) return { text: null, note: rErr.code === "P0001" ? `Limite de ${INVOICE_MONTHLY_LIMIT} leituras de fatura por IA neste mês atingido.` : "Não foi possível iniciar a leitura por IA." };
  const id = reservation as string;
  try {
    const r = await readInvoiceWithAi({ provider: AI_PROVIDER, apiKey: AI_API_KEY, model: INVOICE_MODEL, pages });
    await supabase.rpc("finish_ai_call", { p_id: id, p_ok: true, p_in: r.usage.input, p_out: r.usage.output });
    return r.ok ? { text: r.text, note: null } : { text: null, note: INVOICE_AI_FAILURE_TEXT[r.reason] };
  } catch (e) {
    await supabase.rpc("finish_ai_call", { p_id: id, p_ok: false, p_in: 0, p_out: 0 });
    return { text: null, note: describeAiError(e) };
  }
}

async function buildReview(parsed: ParseResult, meta: Meta, warnings: string[], invoice?: InvoiceInfo): Promise<ImportState> {
  if (parsed.items.length === 0) return err(parsed.issues[0]?.message ?? "Nenhuma transação encontrada.");
  if (parsed.items.length > MAX_ROWS) return err(`O arquivo tem ${parsed.items.length} linhas; o limite é ${MAX_ROWS}. Divida por período.`);
  const ctx = await getContext();
  const supabase = await createClient();
  const dates = parsed.items.map((i) => i.date).sort();
  const lo = shiftDays(dates[0]!, -3), hi = shiftDays(dates.at(-1)!, 3);
  const col = meta.targetKind === "account" ? "account_id" : "card_id";
  const [{ data: ex }, cats, hist] = await Promise.all([
    supabase.from("transactions").select("id, kind, amount, occurred_on, description, import_key").eq(col, meta.target.split(":")[1]!)
      .is("deleted_at", null).gte("occurred_on", lo).lte("occurred_on", hi).limit(5000),
    getCategories(ctx.household.id),
    getRangeRows(ctx.household.id, shiftMonth(todayInSP().slice(0, 7), -6), todayInSP().slice(0, 7)),
  ]);
  const existing = (ex ?? []).map((r) => ({
    id: r.id as string, kind: r.kind as "expense" | "income", amount: Number(r.amount), date: r.occurred_on as string,
    description: r.description as string, importKey: (r.import_key as string | null) ?? null,
  }));
  if (existing.length >= 5000) warnings.push("Há muitos lançamentos no período; a checagem de duplicatas pode estar incompleta.");
  const history: HistoryRow[] = hist.filter((r) => !r.masked && r.categoryId && r.description).map((r) => ({ description: r.description!, kind: r.kind, categoryId: r.categoryId! }));
  const items = reviewItems({
    items: parsed.items, importedKeys: new Set(existing.flatMap((e) => (e.importKey ? [e.importKey] : []))), existing, history, target: meta.targetKind,
  });
  return { step: "review", meta, items, issues: parsed.issues.slice(0, 50), warnings, categories: cats.map((c) => ({ id: c.id, label: c.label, kind: c.kind })), invoice };
}

function shiftDays(iso: string, d: number) { const t = new Date(Date.parse(iso) + d * 86400000); return t.toISOString().slice(0, 10); }

export async function analyzeFile(fd: FormData): Promise<ImportState> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return err("Escolha um arquivo.");
  if (file.size > MAX_PDF_BYTES) return err("Arquivo grande demais (máximo 5 MB para PDF e 2 MB para CSV/OFX).");
  const target = await resolveTarget(String(fd.get("target") ?? ""));
  if (!target) return err("Escolha uma conta ou um cartão seu.");
  const expenseSign = fd.get("expenseSign") === "positive" ? "positive" : "negative";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const meta: Meta = {
    fileName: file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 200) || "arquivo", sha: sha256(bytes), source: "csv",
    target: `${target.kind === "account" ? "acc" : "card"}:${target.id}`, targetKind: target.kind,
  };
  // PDF (reconhecido pelo conteúdo, não pela extensão): só fatura de cartão nesta versão.
  if (String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") {
    if (target.kind !== "card") return err("PDF vale só para fatura de cartão. Para conta, use OFX ou CSV do banco.");
    const pdf = await extractPdfPages(bytes, String(fd.get("pdfPassword") ?? "") || undefined);
    if (!pdf.ok) {
      return err({
        password: "Este PDF é protegido por senha. Informe a senha no campo “Senha do PDF” e envie de novo.",
        wrong_password: "Senha do PDF incorreta.",
        too_long: "PDF com páginas demais para uma fatura.",
        no_text: "Este PDF não tem texto selecionável (parece escaneado). A leitura de imagens chega na v0.7; por ora use OFX/CSV.",
        invalid: "Não consegui abrir este PDF.",
      }[pdf.reason]);
    }
    let r = parseInvoiceText(pdf.pages, todayInSP());
    const aiWarnings: string[] = [];
    // Plano B por IA: só se o leitor padrão não achou nada, ou achou mas não confere com o total impresso (precisa haver total para validar).
    const needsAi = r.items.length === 0 || (r.info.statedTotal !== null && r.info.matches === null);
    if (needsAi) {
      const ai = await aiInvoiceText(pdf.pages);
      if (ai.text) {
        const r2 = parseInvoiceText([ai.text], todayInSP());
        if (r.items.length === 0 || r2.info.matches !== null) {
          r = r2;
          aiWarnings.push("Esta fatura foi lida por IA (o leitor padrão não reconheceu o formato). Confira cada linha com a fatura original antes de importar.");
        } else {
          aiWarnings.push("A leitura por IA também não conferiu com o total da fatura; mantive a leitura padrão. Confira com a fatura original.");
        }
      } else if (ai.note) aiWarnings.push(ai.note);
      else if (r.items.length === 0) return err(`${r.issues[0]?.message ?? "Não encontrei lançamentos neste PDF."} Para tentar por IA, configure a chave no servidor (${AI_MISSING_KEY_TEXT}).`);
    }
    // Compra parcelada: a parcela desta fatura vai para o fechamento e as seguintes para os meses seguintes.
    const terms = target.terms;
    const closing = closingBefore(r.info.dueDate ?? shiftDays(todayInSP(), 1), terms);
    const ex = expandInstallments(r.items, closing, terms);
    const warnings: string[] = [...aiWarnings];
    if (ex.items.length > MAX_ROWS) {
      warnings.push("Muitas parcelas futuras para gerar de uma vez; importei só as parcelas desta fatura.");
      return buildReview(r, { ...meta, source: "pdf" }, warnings, r.info);
    }
    return buildReview({ ...r, items: ex.items }, { ...meta, source: "pdf" }, warnings, { ...r.info, projectedInstallments: ex.generated });
  }
  if (file.size > MAX_BYTES) return err("Arquivo grande demais (máximo 2 MB para CSV/OFX).");
  const text = decodeBytes(bytes);
  const looksOfx = /\.(ofx|qfx)$/i.test(file.name) || /<OFX[\s>]|OFXHEADER/i.test(text.slice(0, 2000));
  if (looksOfx) {
    const r = parseOfx(text);
    const warnings: string[] = [];
    if (r.info.isCard && target.kind === "account") warnings.push("Este OFX parece ser de cartão de crédito, mas você escolheu uma conta.");
    if (!r.info.isCard && target.kind === "card") warnings.push("Este OFX parece ser de conta corrente, mas você escolheu um cartão.");
    if (r.issues.some((i) => i.line === 0 && i.message.startsWith("Moeda"))) return err(r.issues.find((i) => i.line === 0)!.message);
    return buildReview(r, { ...meta, source: "ofx" }, warnings);
  }
  const { rows, delimiter } = parseCsvText(text);
  if (rows.length < 1) return err("O arquivo está vazio.");
  const headerIndex = findHeaderIndex(rows);
  const headers = headerIndex >= 0 ? rows[headerIndex]! : rows[0]!.map((_, i) => `Coluna ${i + 1}`);
  const dataRows = rows.slice(headerIndex + 1);
  if (dataRows.length === 0) return err("Não encontrei linhas de dados abaixo do cabeçalho.");
  return { step: "mapping", meta, text, delimiter, headerIndex, headers, preview: dataRows.slice(0, 5), mapping: guessMapping(headers), expenseSign };
}

const mappingSchema = z.object({
  date: z.number().int().nullable(), description: z.number().int().nullable(), amount: z.number().int().nullable(),
  debit: z.number().int().nullable(), credit: z.number().int().nullable(),
});

export async function analyzeCsv(fd: FormData): Promise<ImportState> {
  const text = String(fd.get("text") ?? "");
  if (!text || text.length > MAX_BYTES * 2) return err("Arquivo inválido.");
  const target = await resolveTarget(String(fd.get("target") ?? ""));
  if (!target) return err("Escolha uma conta ou um cartão seu.");
  let mapping: Mapping;
  try { mapping = mappingSchema.parse(JSON.parse(String(fd.get("mapping") ?? ""))); } catch { return err("Mapeamento inválido."); }
  if (mapping.date === null) return err("Indique qual coluna é a data.");
  if (mapping.amount === null && mapping.debit === null && mapping.credit === null) return err("Indique a coluna do valor (ou débito e crédito).");
  const delimiter = String(fd.get("delimiter") ?? ";");
  if (![";", ",", "\t", "|"].includes(delimiter)) return err("Delimitador inválido.");
  const headerIndex = Number(fd.get("headerIndex"));
  if (!Number.isInteger(headerIndex) || headerIndex < -1) return err("Cabeçalho inválido.");
  const expenseSign = fd.get("expenseSign") === "positive" ? "positive" : "negative";
  const { rows } = parseCsvText(text, delimiter);
  const parsed = mapCsvRows(rows.slice(headerIndex + 1), headerIndex + 2, mapping, { expenseSign });
  const meta: Meta = {
    fileName: String(fd.get("fileName") ?? "arquivo.csv").replace(/[^\w.\- ()]/g, "_").slice(0, 200), sha: sha256(text), source: "csv",
    target: `${target.kind === "account" ? "acc" : "card"}:${target.id}`, targetKind: target.kind,
  };
  return buildReview(parsed, meta, []);
}

const itemSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isPlausibleIso), amount: z.number().int().min(1).max(10 ** 12), kind: z.enum(["expense", "income"]),
  raw: z.string().max(400), externalId: z.string().max(100).nullable(), description: z.string().max(400),
  categoryId: z.string().uuid().nullable(), include: z.boolean(), purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isPlausibleIso).nullish(),
});
const payloadSchema = z.object({
  meta: z.object({ fileName: z.string().max(200), sha: z.string().regex(/^[0-9a-f]{64}$/), source: z.enum(["csv", "ofx", "pdf"]), target: z.string().regex(targetRe) }),
  scope: z.enum(["personal", "family"]), privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail"),
  myShare: z.number().int().min(0).max(100).default(50), items: z.array(itemSchema).min(1).max(MAX_ROWS),
});

export async function confirmImport(payloadJson: string): Promise<ImportState> {
  let p: z.infer<typeof payloadSchema>;
  try { p = payloadSchema.parse(JSON.parse(payloadJson)); } catch { return err("Dados da revisão inválidos. Envie o arquivo de novo."); }
  const target = await resolveTarget(p.meta.target);
  if (!target) return err("Conta ou cartão não encontrado.");
  const ctx = await getContext();
  // As chaves são recalculadas aqui, sobre TODAS as linhas na ordem original: não dependem do que o navegador mandou.
  const keys = assignKeys(p.items);
  const chosen = p.items.map((it, i) => ({ it, key: keys[i]! })).filter((x) => x.it.include);
  if (chosen.length === 0) return err("Nenhuma linha marcada para importar.");
  if (target.kind === "card" && chosen.some((x) => x.it.kind === "income")) return err("Cartão só aceita despesas. Desmarque os créditos.");
  let split: Record<string, number> | null = null;
  if (p.scope === "family") {
    const ids = ctx.members.map((m) => m.user_id).sort();
    const other = ids.filter((i) => i !== ctx.userId);
    split = other.length === 1 ? { [ctx.userId]: p.myShare * 100, [other[0]!]: 10000 - p.myShare * 100 } : splitEqual(ids);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_transactions", {
    p: {
      household_id: ctx.household.id, source: p.meta.source, file_name: p.meta.fileName, file_sha256: p.meta.sha,
      [target.kind === "account" ? "account_id" : "card_id"]: target.id, scope: p.scope, privacy: p.scope === "personal" ? p.privacy : "detail", split_bps: split,
      items: chosen.map(({ it, key }) => ({ kind: it.kind, amount: it.amount, occurred_on: it.date, description: cleanDescription(it.description || it.raw), category_id: it.categoryId, key, purchase_date: it.purchaseDate ?? null })),
    },
  });
  if (error) return err("Não foi possível importar. Nada foi gravado. Confira a conta, as categorias e a divisão.");
  const r = data as { batch_id: string | null; imported: number; duplicates: number };
  revalidatePath("/importar"); revalidatePath("/lancamentos"); revalidatePath("/inicio"); revalidatePath("/contas"); revalidatePath("/cartoes");
  return { step: "done", imported: r.imported, duplicates: r.duplicates, batchId: r.batch_id };
}

export async function undoImport(batchId: string): Promise<void> {
  if (!z.string().uuid().safeParse(batchId).success) redirect("/importar");
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_import", { p_batch: batchId });
  revalidatePath("/importar"); revalidatePath("/lancamentos"); revalidatePath("/inicio"); revalidatePath("/contas"); revalidatePath("/cartoes");
  redirect(error ? "/importar?erro=1" : "/importar?desfeito=1");
}
