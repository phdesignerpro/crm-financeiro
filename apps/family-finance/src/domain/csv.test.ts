import { describe, expect, it } from "vitest";
import { centsToCsv, toCsv } from "./csv";

describe("csv", () => {
  it("formata centavos com vírgula", () => {
    expect(centsToCsv(123456)).toBe("1234,56");
    expect(centsToCsv(-5)).toBe("-0,05");
    expect(centsToCsv(0)).toBe("0,00");
  });
  it("gera cabeçalho, BOM, data dd/mm/aaaa e despesa negativa", () => {
    const out = toCsv([
      { date: "2026-12-05", kind: "Despesa", description: "Mercado", category: "Alimentação", origin: "Conta Jo", status: "Realizado", amount: 15050 },
      { date: "2026-12-06", kind: "Receita", description: "Salário", category: "Salário", origin: "Conta Jo", status: "Realizado", amount: 500000 },
    ]);
    expect(out.startsWith("\uFEFFData;Tipo;")).toBe(true);
    expect(out).toContain("05/12/2026;Despesa;Mercado;Alimentação;Conta Jo;Realizado;-150,50");
    expect(out).toContain("06/12/2026;Receita;Salário;Salário;Conta Jo;Realizado;5000,00");
  });
  it("escapa aspas, ponto e vírgula, quebra de linha", () => {
    const out = toCsv([{ date: "2026-12-05", kind: "Despesa", description: 'Padaria "Boa"; pão\nquente', category: "x", origin: "y", status: "z", amount: 100 }]);
    expect(out).toContain('"Padaria ""Boa""; pão\nquente"');
  });
  it("neutraliza fórmulas de planilha", () => {
    const out = toCsv([{ date: "2026-12-05", kind: "Despesa", description: "=HYPERLINK(\"x\")", category: "+1", origin: "@a", status: "z", amount: 100 }]);
    expect(out).toContain("'=HYPERLINK");
    expect(out).toContain(";'+1;");
    expect(out).toContain(";'@a;");
  });
});

describe("toTableCsv", () => {
  it("cabeçalho, BOM, separador ; e escape", async () => {
    const { toTableCsv } = await import("./csv");
    const out = toTableCsv(["A", "B"], [["x;y", "=1+1"], ["a", "b"]]);
    expect(out.startsWith("\uFEFFA;B\r\n")).toBe(true);
    expect(out).toContain('"x;y";\'=1+1');
    expect(out.endsWith("a;b\r\n")).toBe(true);
  });
});
