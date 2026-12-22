export const BACKUP_SCHEMA = 1;

export type BackupInput = {
  generatedAt: string; todayISO: string; householdName: string; userName: string;
  data: Record<string, unknown>;
};

/** Monta o arquivo de backup: cabeçalho com versão do formato e o que está (e o que não está) incluído. */
export function buildBackup(i: BackupInput) {
  const counts = Object.fromEntries(Object.entries(i.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : v == null ? 0 : 1]));
  return {
    app: "PH Family Finance",
    schema: BACKUP_SCHEMA,
    generatedAt: i.generatedAt,
    timezone: "America/Sao_Paulo",
    household: i.householdName,
    exportedBy: i.userName,
    formats: "datas em aaaa-mm-dd (formato de máquina), valores em centavos (inteiros), horários em UTC",
    privacy: "Contém somente o que a sua conta tem permissão de ver. Gastos pessoais privados da outra pessoa vêm mascarados ou ficam de fora; cartões da outra pessoa não são exportados. Não inclui senhas, chaves, anexos nem arquivos de importação.",
    counts,
    ...i.data,
  };
}

export const backupFileName = (todayISO: string) => `ph-family-finance-backup-${todayISO}.json`;
