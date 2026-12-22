import { DateInput } from "@/components/date-input";

/** Intervalo livre: duas datas em DD/MM/AAAA, enviadas por GET como aaaa-mm-dd. */
export function PeriodForm({ view, de, ate, max }: { view: string; de: string; ate: string; max: string }) {
  return (
    <form method="get" action="/relatorios" className="flex flex-wrap items-end gap-3 no-print">
      <input type="hidden" name="p" value="livre" /><input type="hidden" name="v" value={view} />
      <label className="lbl">De<DateInput name="de" defaultValue={de} required max={max} /></label>
      <label className="lbl">Até<DateInput name="ate" defaultValue={ate} required max={max} /></label>
      <button className="btn sm">Aplicar</button>
    </form>
  );
}
