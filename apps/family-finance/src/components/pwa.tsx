"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState } from "react";

/** Registra o service worker (só em produção: no `next dev` ele atrapalharia o recarregamento). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { /* sem service worker o app funciona igual, só sem a tela offline */ });
  }, []);
  return null;
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * "Instalar app": no Chrome/Edge/Android mostra o botão do navegador; no iPhone/iPad (que não tem botão) explica o caminho
 * pelo menu Compartilhar. Some sozinho quando o app já está instalado.
 */
export function InstallApp({ className = "" }: { className?: string }) {
  const [ev, setEv] = useState<InstallEvent | null>(null);
  const [mode, setMode] = useState<"hidden" | "button" | "ios">("hidden");
  useEffect(() => {
    if (isStandalone()) return;
    if (isIOS()) setMode("ios");
    const onPrompt = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); setMode("button"); };
    const onInstalled = () => { setEv(null); setMode("hidden"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (mode === "hidden") return null;
  if (mode === "button" && ev) {
    return (
      <button type="button" className={`btn ghost sm ${className}`} onClick={async () => { await ev.prompt(); await ev.userChoice; setEv(null); setMode("hidden"); }}>
        <Download size={15} aria-hidden /> Instalar app
      </button>
    );
  }
  if (mode === "ios") {
    return (
      <p className={`flex items-start gap-2 text-xs text-muted ${className}`}>
        <Share size={14} className="mt-0.5 shrink-0" aria-hidden />
        <span>Para instalar: toque em <b className="text-ink">Compartilhar</b> e depois em <b className="text-ink">Adicionar à Tela de Início</b>.</span>
      </p>
    );
  }
  return null;
}
