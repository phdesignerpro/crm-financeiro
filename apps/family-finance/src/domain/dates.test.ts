import { describe, expect, it } from "vitest";
import { formatDate, parseDate, formatDateTime, maskDate, todayInSP } from "./dates";

describe("datas pt-BR", () => {
  it("formatDate sem deslocamento de fuso", () => expect(formatDate("2026-12-21")).toBe("21/12/2026"));
  it("parseDate válida e inválida", () => {
    expect(parseDate("29/02/2028")).toBe("2028-02-29");
    expect(parseDate("29/02/2027")).toBeNull();
    expect(parseDate("31/04/2026")).toBeNull();
    expect(parseDate("2026-12-21")).toBeNull();
  });
  it("formatDateTime em São Paulo, 24 h", () => {
    expect(formatDateTime("2026-12-21T02:30:00Z")).toBe("20/12/2026 23:30");
    expect(formatDateTime("2026-12-21T15:05:00Z")).toBe("21/12/2026 12:05");
    expect(formatDateTime("2026-12-21T03:00:00Z")).toBe("21/12/2026 00:00");
  });
  it("todayInSP vira o dia às 03:00 UTC", () => {
    expect(todayInSP(new Date("2026-12-21T02:59:00Z"))).toBe("2026-12-20");
    expect(todayInSP(new Date("2026-12-21T03:00:00Z"))).toBe("2026-12-21");
  });
});

describe("maskDate", () => {
  it("monta dd/mm/aaaa enquanto digita", () => {
    expect(maskDate("2")).toBe("2");
    expect(maskDate("211")).toBe("21/1");
    expect(maskDate("21122026")).toBe("21/12/2026");
  });
  it("ignora letras e passa de 8 dígitos", () => {
    expect(maskDate("21/12/2026999")).toBe("21/12/2026");
    expect(maskDate("ab1c2")).toBe("12");
    expect(maskDate("")).toBe("");
  });
  it("o resultado completo é aceito por parseDate", () => {
    expect(parseDate(maskDate("29022028"))).toBe("2028-02-29");
    expect(parseDate(maskDate("29022027"))).toBeNull();
  });
});

describe("datas com ano plausível", () => {
  it("parseDate recusa anos fora de 1990 a 2100 (erro de digitação como 0252)", async () => {
    const { parseDate } = await import("./dates");
    expect(parseDate("15/12/0252")).toBeNull();
    expect(parseDate("15/12/2026")).toBe("2026-12-15");
    expect(parseDate("01/01/1989")).toBeNull();
    expect(parseDate("31/12/2101")).toBeNull();
  });
  it("isPlausibleIso", async () => {
    const { isPlausibleIso } = await import("./dates");
    expect(isPlausibleIso("0252-12-15")).toBe(false);
    expect(isPlausibleIso("2026-12-15")).toBe(true);
  });
});
