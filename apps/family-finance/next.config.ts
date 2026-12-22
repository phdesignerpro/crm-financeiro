import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Upload de extratos/faturas: o padrão de 1 MB barraria arquivos de até 2 MB (CSV/OFX) e 5 MB (PDF) mais o envio do CSV na etapa de colunas.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  turbopack: { root: path.resolve(process.cwd()), rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } } },
  async headers() {
    return [
      // O service worker nunca pode ficar em cache velho e só pode executar código do próprio site.
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default nextConfig;
