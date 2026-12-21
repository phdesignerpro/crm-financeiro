import { describe, expect, it } from "vitest";
import { CARD_PRESETS, darken, DEFAULT_CARD_COLOR, HEX, safeColor, textOn } from "./card-colors";

describe("card-colors", () => {
  it("todas as cores predefinidas são válidas e sem repetição", () => {
    for (const p of CARD_PRESETS) expect(p.color).toMatch(HEX);
    expect(new Set(CARD_PRESETS.map((p) => p.color)).size).toBe(CARD_PRESETS.length);
  });
  it("safeColor cai no padrão quando inválida", () => {
    expect(safeColor("roxo")).toBe(DEFAULT_CARD_COLOR);
    expect(safeColor(null)).toBe(DEFAULT_CARD_COLOR);
    expect(safeColor("#8a05be")).toBe("#8A05BE");
  });
  it("texto claro em fundo escuro e escuro em fundo claro", () => {
    expect(textOn("#242424")).toBe("#FFFFFF");
    expect(textOn("#8A05BE")).toBe("#FFFFFF");
    expect(textOn("#FAE128")).toBe("#111111");
    expect(textOn("#21C25E")).toBe("#111111");
  });
  it("toda cor predefinida tem contraste mínimo de 4,5 com o texto escolhido", () => {
    const L = (h: string) => { const c = (i: number) => { const s = parseInt(h.slice(i, i + 2), 16) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * c(1) + 0.7152 * c(3) + 0.0722 * c(5); };
    for (const p of CARD_PRESETS) {
      const a = L(p.color), b = L(textOn(p.color));
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), p.name).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("darken mistura com preto", () => {
    expect(darken("#FFFFFF", 0.5)).toBe("#808080");
    expect(darken("#000000", 0.3)).toBe("#000000");
  });
});
