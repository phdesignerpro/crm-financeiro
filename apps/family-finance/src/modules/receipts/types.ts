import type { Cents } from "@/domain/money";
import type { MatchCandidate, PaymentHint } from "@/domain/receipt";

export type ReceiptState =
  | null
  | { step: "error"; error: string }
  | {
      step: "review"; sha: string; model: string; merchant: string; date: string | null; total: Cents | null;
      items: { description: string; amount: Cents | null }[]; warnings: string[]; payment: PaymentHint; matches: MatchCandidate[];
      usage: { used: number; limit: number };
    }
  | { step: "done"; linked: boolean; merchant: string };
