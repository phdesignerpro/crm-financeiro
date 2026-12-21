import { describe, expect, it } from "vitest";
import { formatBRL, parseBRL, splitByBps, assertCents } from "./money";

describe("parseBRL", () => {
  it.each([
    ["1.234,56", 123456], ["R$ 12,5", 1250], ["0,99", 99], ["-3,00", -300], ["(3,00)", -300],
    ["12.50", 1250], ["1.000", 100000], ["1.234.567,89", 123456789], ["7", 700],
  ])("%s -> %i", (s, v) => expect(parseBRL(s)).toBe(v));
  it.each(["", "abc", "1,234", "1,2,3", "R$", "12,"])("rejeita %j", (s) => expect(parseBRL(s)).toBeNull());
});

describe("formatBRL", () => {
  it("formata pt-BR", () => expect(formatBRL(123456).replace(/\u00a0/g, " ")).toBe("R$ 1.234,56"));
  it("rejeita não inteiros", () => expect(() => formatBRL(10.5)).toThrow());
  it("assertCents", () => expect(assertCents(5)).toBe(5));
});

describe("splitByBps", () => {
  it("50/50 exato", () => expect(splitByBps(10000, [5000, 5000])).toEqual([5000, 5000]));
  it("resto vai a quem pagou", () => {
    expect(splitByBps(1001, [5000, 5000], 0)).toEqual([501, 500]);
    expect(splitByBps(1001, [5000, 5000], 1)).toEqual([500, 501]);
  });
  it("3 partes soma exata", () => expect(splitByBps(100, [3333, 3333, 3334]).reduce((a, b) => a + b)).toBe(100));
  it("valor negativo (estorno) preserva a soma", () => expect(splitByBps(-1001, [5000, 5000])).toEqual([-501, -500]));
  it("propriedade: soma sempre igual ao total", () => {
    for (let i = 0; i < 2000; i++) {
      const total = Math.floor(Math.random() * 10_000_000) - 5_000_000;
      const a = Math.floor(Math.random() * 10001);
      const parts = splitByBps(total, [a, 10000 - a], Math.round(Math.random()));
      expect(parts[0]! + parts[1]!).toBe(total);
    }
  });
  it("valida entradas", () => {
    expect(() => splitByBps(100, [5000, 4000])).toThrow();
    expect(() => splitByBps(100, [])).toThrow();
    expect(() => splitByBps(100, [10000], 1)).toThrow();
    expect(() => splitByBps(1.5, [10000])).toThrow();
  });
});
