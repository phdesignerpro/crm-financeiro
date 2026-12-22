/** Página mostrada quando o app é aberto sem internet. HTML puro e autocontido: tem que funcionar sem nenhum outro arquivo. */
const HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#18181B"><title>Sem conexão · PH Finance</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F5F5F6;color:#0B0B0D}
.box{max-width:380px;text-align:center;background:#fff;border:1px solid #E4E4E7;border-radius:20px;padding:32px 24px}
.logo{width:56px;height:56px;border-radius:14px;background:#0B0B0D;color:#fff;display:grid;place-items:center;margin:0 auto 16px}
h1{font-size:20px;margin:0 0 8px}p{margin:0 0 20px;color:#62626B;font-size:14px;line-height:1.5}
button{font:inherit;font-weight:600;background:#E32636;color:#fff;border:0;border-radius:12px;padding:12px 20px;min-height:44px;cursor:pointer}
@media (prefers-color-scheme:dark){body{background:#0B0B0D;color:#ECECEE}.box{background:#151518;border-color:#2A2A2F}p{color:#A1A1AA}}
</style></head><body><main class="box"><div class="logo" aria-hidden="true"><svg viewBox="175 148 360 360" width="34" height="34"><path fill="#fff" fill-rule="evenodd" d="M188 179H352C403 179 445 215 445 260C445 306 406 324 359 340C312 356 277 376 247 404V477H188ZM252 240H348C365 240 375 250 375 264C375 280 363 288 341 295C309 305 278 316 252 330Z"/><path fill="#E32636" d="M264 413H299V477H264ZM316 381H352V477H316ZM370 353L405 339H463V236H522V477H463V393H406V477H370Z"/></svg></div>
<h1>Sem conexão</h1>
<p>O PH Finance precisa de internet para mostrar seus dados. Por segurança, nada financeiro fica guardado no aparelho para uso offline.</p>
<button type="button" onclick="location.reload()">Tentar de novo</button></main></body></html>`;

export function GET() {
  return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}
