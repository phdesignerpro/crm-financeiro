import type { Cents } from "../money";

/** Uma linha lida do arquivo, já em formato neutro. `amount` é sempre positivo; o sentido está em `kind`. */
export type ParsedItem = {
  line: number;                 // posição no arquivo, para mensagens de erro
  date: string;                 // aaaa-mm-dd
  amount: Cents;                // > 0
  kind: "expense" | "income";
  raw: string;                  // descrição original (usada na chave de duplicidade)
  externalId: string | null;    // FITID do OFX
  installment?: { number: number; count: number }; // detectado no texto da fatura (ex.: 03/10)
  purchaseDate?: string;        // data original da compra (parcelas de fatura): só exibição; `date` define a fatura
  info?: string;                // observação neutra mostrada na revisão (ex.: parcela gerada)
  hintText?: string;            // motivo para vir desmarcada na revisão (ex.: financiamento, compra estornada)
};
export type ParseIssue = { line: number; message: string };
export type ParseResult = { items: ParsedItem[]; issues: ParseIssue[] };
export const MAX_ROWS = 1000;
export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 30;
