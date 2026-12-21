import { redirect } from "next/navigation";
import { SimpleForm } from "@/components/forms";
import { SetupNeeded } from "@/components/setup-needed";
import { isConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { createHousehold } from "@/modules/household/actions";

export const metadata = { title: "Bem-vindo" };

export default async function BemVindo() {
  if (!isConfigured) return <SetupNeeded />;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/entrar");
  const { count } = await supabase.from("household_members").select("*", { count: "exact", head: true }).eq("status", "active");
  if (count) redirect("/inicio");
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-4">
      <section className="card grid gap-4">
        <h1 className="font-display text-2xl font-semibold">Crie o núcleo da família</h1>
        <p className="text-muted">É o espaço compartilhado onde ficam as finanças consolidadas. Depois você convida a outra pessoa. Se recebeu um convite, abra o link dele em vez de criar um núcleo.</p>
        <SimpleForm action={createHousehold} label="Nome do núcleo" field="name" placeholder="Ex.: Casa Silva" button="Criar núcleo" />
      </section>
    </main>
  );
}
