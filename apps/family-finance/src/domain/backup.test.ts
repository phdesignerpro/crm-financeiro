import { describe, expect, it } from "vitest";
import { backupFileName, buildBackup, BACKUP_SCHEMA } from "./backup";

describe("backup", () => {
  const b = buildBackup({ generatedAt: "2026-12-22T10:00:00.000Z", todayISO: "2026-12-22", householdName: "Casa", userName: "Pedro", data: { accounts: [1, 2], goals: [], settings: { a: 1 }, nada: null } });
  it("tem versão do formato, fuso e o aviso de privacidade", () => {
    expect(b.schema).toBe(BACKUP_SCHEMA);
    expect(b.timezone).toBe("America/Sao_Paulo");
    expect(b.privacy).toMatch(/permissão de ver/);
  });
  it("conta os itens de cada seção", () => expect(b.counts).toEqual({ accounts: 2, goals: 0, settings: 1, nada: 0 }));
  it("não leva e-mail nem identificadores de login no cabeçalho", () => expect(JSON.stringify({ ...b, accounts: undefined })).not.toMatch(/@/));
  it("nome do arquivo com a data", () => expect(backupFileName("2026-12-22")).toBe("ph-family-finance-backup-2026-12-22.json"));
});
