import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";
import { GET as offline } from "./offline/route";

const pub = (p: string) => path.join(process.cwd(), "public", p);

describe("manifest do PWA", () => {
  const m = manifest();
  it("tem o necessário para instalar", () => {
    expect(m.name).toBeTruthy();
    expect(m.display).toBe("standalone");
    expect(m.start_url?.startsWith("/")).toBe(true);
    expect(m.lang).toBe("pt-BR");
    const sizes = (m.icons ?? []).map((i) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toContain("192x192:any");
    expect(sizes).toContain("512x512:any");
    expect(sizes).toContain("512x512:maskable");
  });
  it("todo ícone e atalho aponta para algo que existe", () => {
    for (const i of m.icons ?? []) if (i.src.endsWith(".png")) expect(existsSync(pub(i.src)), i.src).toBe(true);
    expect(existsSync(path.join(process.cwd(), "src/app/icon.svg"))).toBe(true);
    expect(existsSync(pub("apple-touch-icon.png"))).toBe(true);
    for (const s of m.shortcuts ?? []) expect(s.url.startsWith("/")).toBe(true);
  });
  it("o início do app fica dentro do escopo", () => expect(m.start_url?.startsWith(m.scope ?? "/")).toBe(true));
});

describe("service worker", () => {
  type Listener = (e: unknown) => void;
  function load(fetchImpl: (r: unknown) => Promise<unknown>, cached: Record<string, unknown> = {}) {
    const handlers: Record<string, Listener> = {};
    const store = new Map<string, unknown>(Object.entries(cached));
    const calls = { put: 0, add: 0 };
    const self = { addEventListener: (t: string, h: Listener) => { handlers[t] = h; }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() } };
    const caches = {
      open: async () => ({ add: async (r: { url?: string } | string) => { calls.add++; store.set(typeof r === "string" ? r : (r.url ?? "/offline"), "offline"); }, put: async () => { calls.put++; } }),
      match: async (u: string) => store.get(u),
      keys: async () => [], delete: async () => true,
    };
    vm.runInNewContext(readFileSync(pub("sw.js"), "utf8"), { self, caches, fetch: fetchImpl, Request: class { constructor(public url: string) {} }, Response: { error: () => "erro" } });
    return { handlers, calls };
  }
  const event = (mode: string, method = "GET") => {
    let responded: Promise<unknown> | null = null;
    return { request: { mode, method, url: "/x" }, respondWith: (p: Promise<unknown>) => { responded = p; }, get responded() { return responded; } };
  };

  it("não intercepta nada que não seja abrir uma tela (API, scripts, imagens, formulários)", () => {
    const { handlers } = load(() => Promise.resolve("rede"));
    for (const [mode, method] of [["cors", "GET"], ["no-cors", "GET"], ["same-origin", "GET"], ["navigate", "POST"]] as const) {
      const e = event(mode, method);
      handlers.fetch!(e);
      expect(e.responded, `${mode} ${method}`).toBeNull();
    }
  });
  it("navegação com internet vem da rede", async () => {
    const { handlers } = load(() => Promise.resolve("rede"));
    const e = event("navigate");
    handlers.fetch!(e);
    expect(await e.responded).toBe("rede");
  });
  it("navegação sem internet mostra a página offline", async () => {
    const { handlers } = load(() => Promise.reject(new Error("offline")), { "/offline": "pagina-offline" });
    const e = event("navigate");
    handlers.fetch!(e);
    expect(await e.responded).toBe("pagina-offline");
  });
  it("nunca grava no cache respostas das telas (dado financeiro não fica no aparelho)", async () => {
    const { handlers, calls } = load(() => Promise.resolve("rede"));
    const e = event("navigate");
    handlers.fetch!(e);
    await e.responded;
    expect(calls.put).toBe(0);
    expect(readFileSync(pub("sw.js"), "utf8")).not.toMatch(/\.put\(|addAll/);
  });
});

describe("página offline", () => {
  it("é HTML autocontido, em português, sem depender de scripts externos", async () => {
    const r = offline();
    expect(r.headers.get("content-type")).toContain("text/html");
    const html = await r.text();
    expect(html).toContain("Sem conexão");
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
  });
});
