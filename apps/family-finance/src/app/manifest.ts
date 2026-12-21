import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PH Family Finance",
    short_name: "Family Finance",
    description: "Gestão financeira pessoal e familiar.",
    lang: "pt-BR",
    start_url: "/inicio",
    display: "standalone",
    background_color: "#F6F7F9",
    theme_color: "#375AD6",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
