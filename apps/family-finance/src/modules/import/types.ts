import type { Mapping } from "@/domain/import/csv";
import type { ReviewItem } from "@/domain/import/dedupe";
import type { InvoiceInfo } from "@/domain/import/pdf-invoice";

export type Target = { kind: "account" | "card"; id: string; name: string };
export type CategoryOpt = { id: string; label: string; kind: "expense" | "income" };
export type Meta = { fileName: string; sha: string; source: "csv" | "ofx" | "pdf"; target: string; targetKind: "account" | "card" };

export type ImportState =
  | null
  | { step: "error"; error: string }
  | { step: "mapping"; meta: Meta; text: string; delimiter: string; headerIndex: number; headers: string[]; preview: string[][]; mapping: Mapping; expenseSign: "negative" | "positive" }
  | { step: "review"; meta: Meta; items: ReviewItem[]; issues: { line: number; message: string }[]; warnings: string[]; categories: CategoryOpt[]; invoice?: InvoiceInfo }
  | { step: "done"; imported: number; duplicates: number; batchId: string | null };
