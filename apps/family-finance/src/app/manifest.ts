import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/inicio",
    name: "PH Family Finance",
    short_name: "Family Finance",
    description: "Gestão financeira pessoal e familiar.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B0B0D",
    theme_color: "#18181B",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Novo lançamento", short_name: "Lançar", url: "/lancamentos/novo", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Cartões", url: "/cartoes", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Relatórios", url: "/relatorios", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
  };
}
