export const HEX = /^#[0-9A-Fa-f]{6}$/;
export const DEFAULT_CARD_COLOR = "#375AD6";

/** Cores aproximadas de bancos e carteiras (só aparência; não é logotipo nem marca). */
export const CARD_PRESETS: { name: string; color: string }[] = [
  { name: "Nubank", color: "#8A05BE" }, { name: "Itaú", color: "#EC7000" }, { name: "Inter", color: "#FF7A00" },
  { name: "Bradesco", color: "#CC092F" }, { name: "Santander", color: "#EC0000" }, { name: "C6", color: "#242424" },
  { name: "Banco do Brasil", color: "#FAE128" }, { name: "Caixa", color: "#005CA9" }, { name: "XP", color: "#111111" },
  { name: "PicPay", color: "#21C25E" }, { name: "Mercado Pago", color: "#00B1EA" }, { name: "Azul", color: DEFAULT_CARD_COLOR },
];

export const safeColor = (c: string | null | undefined): string => (c && HEX.test(c) ? c.toUpperCase() : DEFAULT_CARD_COLOR);

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
/** Luminância relativa (WCAG) de #RRGGBB. */
export function luminance(hex: string): number {
  const h = safeColor(hex);
  return 0.2126 * lin(parseInt(h.slice(1, 3), 16)) + 0.7152 * lin(parseInt(h.slice(3, 5), 16)) + 0.0722 * lin(parseInt(h.slice(5, 7), 16));
}
/** Cor de texto (preto ou branco) com mais contraste sobre o fundo informado. */
export function textOn(bg: string): "#FFFFFF" | "#111111" {
  const l = luminance(bg);
  const white = 1.05 / (l + 0.05), dark = (l + 0.05) / (luminance("#111111") + 0.05);
  return dark >= white ? "#111111" : "#FFFFFF";
}

/** Escurece em `pct` (0 a 1) misturando com preto: usado no degradê do cartão. */
export function darken(hex: string, pct: number): string {
  const h = safeColor(hex);
  const ch = (i: number) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - pct)).toString(16).padStart(2, "0");
  return `#${ch(1)}${ch(3)}${ch(5)}`.toUpperCase();
}
