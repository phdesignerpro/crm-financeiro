import { AuthForm } from "@/components/forms";
import { SetupNeeded } from "@/components/setup-needed";
import { isConfigured } from "@/lib/env";
import { safeNext } from "@/domain/safe-next";
import { signIn, signUp } from "@/modules/household/actions";

export const metadata = { title: "Entrar" };

export default async function Entrar({ searchParams }: { searchParams: Promise<{ next?: string; modo?: string }> }) {
  if (!isConfigured) return <SetupNeeded />;
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const cadastro = sp.modo === "cadastro";
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-4">
      <div className="flex items-center gap-3">
        <div className="av" style={{ background: "var(--accent)", color: "var(--accent-ink)", fontFamily: "var(--font-display)" }}>PH</div>
        <div className="font-bold">PH Family Finance</div>
      </div>
      <section className="card grid gap-4">
        <h1 className="font-display text-2xl font-semibold">{cadastro ? "Criar conta" : "Entrar"}</h1>
        <AuthForm action={cadastro ? signUp : signIn} mode={cadastro ? "up" : "in"} next={next} />
        <a className="text-sm text-accent underline" href={`/entrar?${new URLSearchParams({ next, ...(cadastro ? {} : { modo: "cadastro" }) })}`}>
          {cadastro ? "Já tenho conta" : "Criar uma conta"}
        </a>
      </section>
    </main>
  );
}
