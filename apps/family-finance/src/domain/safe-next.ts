/** Aceita apenas caminhos internos ("/x/y"), evitando redirecionamento aberto. */
export function safeNext(v: unknown): string {
  return typeof v === "string" && /^\/(?!\/)[\w\-./]*$/.test(v) ? v : "/inicio";
}
