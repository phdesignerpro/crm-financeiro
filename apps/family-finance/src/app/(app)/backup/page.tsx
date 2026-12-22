import Link from "next/link";
import { Download, FileSpreadsheet } from "lucide-react";
import { formatDate, todayInSP } from "@/domain/dates";

export const metadata = { title: "Backup" };

export default function Backup() {
  const today = todayInSP();
  const y = today.slice(0, 4);
  return (
    <div className="grid gap-4">
      <div><h1 className="page-title">Backup e exportação</h1>
        <p className="text-muted">Guarde uma cópia dos seus dados fora do app. O arquivo traz só o que a sua conta tem permissão de ver.</p></div>

      <section className="card grid gap-3" aria-label="Backup completo">
        <h2 className="text-sm font-semibold">Backup completo (JSON)</h2>
        <p className="text-sm">Contas, categorias, lançamentos, transferências, cartões e suas compras, metas, patrimônio e a configuração da reserva. Datas no arquivo ficam como aaaa-mm-dd e valores em centavos, porque é um formato para máquinas.</p>
        <div><a className="btn" href="/backup/export" download><Download size={16} aria-hidden /> Baixar backup de hoje ({formatDate(today)})</a></div>
        <ul className="grid gap-1 text-sm text-muted">
          <li>• Gastos pessoais privados da outra pessoa vêm mascarados (sem descrição nem categoria) ou ficam de fora, como na tela.</li>
          <li>• Cartões da outra pessoa não são exportados; só os seus.</li>
          <li>• Não inclui senhas, chaves, anexos de notas nem os arquivos enviados na importação.</li>
          <li>• Guarde o arquivo em local seguro: ele contém dados financeiros completos e não é criptografado.</li>
        </ul>
      </section>

      <section className="card grid gap-3" aria-label="Planilhas">
        <h2 className="text-sm font-semibold">Planilhas (CSV, abrem no Excel)</h2>
        <p className="text-sm">Datas em DD/MM/AAAA e valores com vírgula; despesas saem negativas.</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn ghost sm" href={`/relatorios/export?p=ano&y=${y}&v=eu&kind=lancamentos`}><FileSpreadsheet size={15} aria-hidden /> Meus lançamentos de {y}</a>
          <a className="btn ghost sm" href={`/relatorios/export?p=ano&y=${y}&v=familia&kind=lancamentos`}><FileSpreadsheet size={15} aria-hidden /> Lançamentos da família em {y}</a>
          <a className="btn ghost sm" href={`/relatorios/export?p=ano&y=${Number(y) - 1}&v=eu&kind=lancamentos`}><FileSpreadsheet size={15} aria-hidden /> Meus lançamentos de {Number(y) - 1}</a>
        </div>
        <p className="text-xs text-muted">Para outros períodos, categorias ou meses, use os botões CSV em <Link className="text-accent underline" href="/relatorios">Relatórios</Link>.</p>
      </section>

      <section className="card grid gap-2" aria-label="Limites">
        <h2 className="text-sm font-semibold">O que este backup não faz</h2>
        <ul className="grid gap-1 text-sm text-muted">
          <li>• <b className="text-ink">Ainda não há restauração pelo app.</b> O arquivo serve para guardar, conferir e migrar manualmente; importá-lo de volta fica para uma versão futura.</li>
          <li>• Não substitui o backup do banco de dados: ele é feito pelo Supabase, conforme o plano contratado (veja em Database, Backups no painel do projeto).</li>
          <li>• Não é automático: baixe de tempos em tempos, por exemplo uma vez por mês.</li>
        </ul>
      </section>
    </div>
  );
}
