import type { Cents } from "../money";

/** Uma linha lida do arquivo, já em formato neutro. `amount` é sempre positivo; o sentido está em `kind`. */
export type ParsedItem = {
  line: number;                 // posição no arquivo, para mensagens de erro
  date: string;                 // aaaa-mm-dd
  amount: Cents;                // > 0
  kind: "expense" | "income";
  raw: string;                  // descrição original (usada na chave de duplicidade)
  externalId: string | null;    // FITID do OFX
};
export type ParseIssue = { line: number; message: string };
export type ParseResult = { items: ParsedItem[]; issues: ParseIssue[] };
export const MAX_ROWS = 1000;
export const MAX_BYTES = 2 * 1024 * 1024;
