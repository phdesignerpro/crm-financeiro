import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/setup-needed";
import { isConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitation } from "@/modules/household/actions";

export const metadata = { title: "Convite" };

export default async function Convite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string }> }) {
  if (!isConfigured) return <SetupNeeded />;
  const { token } = await params;
  const { erro } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/entrar?next=${encodeURIComponent(`/convite/${token}`)}&modo=cadastro`);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-4">
      <section className="card grid gap-4">
        <h1 className="font-display text-2xl font-semibold">Convite para um núcleo familiar</h1>
        <p className="text-muted">Você está entrando como <b className="text-ink">{data.user.email}</b>. Ao aceitar, os dados compartilhados da família ficam visíveis para você conforme as permissões de cada pessoa.</p>
        {erro && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">Convite inválido, expirado ou emitido para outro e-mail.</p>}
        <form action={acceptInvitation.bind(null, token)}><button className="btn w-full">Aceitar convite</button></form>
      </section>
    </main>
  );
}
