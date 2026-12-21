import { extractText, getDocumentProxy } from "unpdf";
import { MAX_PDF_PAGES } from "@/domain/import/types";

export type PdfResult = { ok: true; pages: string[] } | { ok: false; reason: "password" | "wrong_password" | "invalid" | "too_long" | "no_text" };

/** Extrai o texto de um PDF no servidor. Não executa scripts do PDF; a senha só é usada aqui e nunca é guardada. */
export async function extractPdfPages(bytes: Uint8Array, password?: string): Promise<PdfResult> {
  try {
    const pdf = await getDocumentProxy(bytes, { password: password || undefined });
    if (pdf.numPages > MAX_PDF_PAGES) return { ok: false, reason: "too_long" };
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    if (pages.join("").replace(/\s/g, "").length < 20) return { ok: false, reason: "no_text" };
    return { ok: true, pages };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === "PasswordException") return { ok: false, reason: password ? "wrong_password" : "password" };
    return { ok: false, reason: "invalid" };
  }
}
