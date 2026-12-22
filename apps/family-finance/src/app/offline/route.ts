/** Página mostrada quando o app é aberto sem internet. HTML puro e autocontido: tem que funcionar sem nenhum outro arquivo. */
const HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#375AD6"><title>Sem conexão · PH Family Finance</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F6F7F9;color:#111827}
@media (prefers-color-scheme:dark){body{background:#0B0F1A;color:#E5E7EB}.box{background:#111827;border-color:#1F2937}p{color:#9CA3AF}}
.box{max-width:380px;text-align:center;background:#fff;border:1px solid #E5E7EB;border-radius:20px;padding:32px 24px}
.logo{width:56px;height:56px;border-radius:14px;background:#375AD6;color:#fff;display:grid;place-items:center;font-weight:700;font-size:22px;margin:0 auto 16px}
h1{font-size:20px;margin:0 0 8px}p{margin:0 0 20px;color:#6B7280;font-size:14px;line-height:1.5}
button{font:inherit;font-weight:600;background:#375AD6;color:#fff;border:0;border-radius:12px;padding:12px 20px;min-height:44px;cursor:pointer}
</style></head><body><main class="box"><div class="logo" aria-hidden="true">PH</div>
<h1>Sem conexão</h1>
<p>O PH Family Finance precisa de internet para mostrar seus dados. Por segurança, nada financeiro fica guardado no aparelho para uso offline.</p>
<button type="button" onclick="location.reload()">Tentar de novo</button></main></body></html>`;

export function GET() {
  return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}
