import { redirect } from "next/navigation";

/** O módulo Patrimônio saiu do menu (os dados continuam guardados). Links antigos levam a Investimentos. */
export default function Patrimonio() {
  redirect("/investimentos");
}
