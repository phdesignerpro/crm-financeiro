/*
 * Service worker do PH Family Finance.
 * Faz UMA coisa: se a pessoa abrir o app sem internet, mostra uma página de "sem conexão".
 * De propósito NÃO guarda páginas, respostas de API nem dados financeiros: tudo que é do usuário
 * vem sempre da rede (e portanto sempre passa pelo login e pela RLS).
 */
const CACHE = "phff-offline-v1";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Só navegação (abrir/recarregar uma tela). Imagens, scripts, APIs e ações de formulário seguem direto para a rede.
  if (req.mode !== "navigate" || req.method !== "GET") return;
  event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()));
});
