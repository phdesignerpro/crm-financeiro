"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APP_URL } from "@/lib/env";
import { safeNext } from "@/domain/safe-next";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string; link?: string } | null;

const creds = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido.")),
  password: z.string().min(10, "A senha precisa ter ao menos 10 caracteres."),
});

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const p = creds.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(p.data);
  if (error) {
    if (error.code === "email_not_confirmed") return { error: "Confirme seu e-mail pelo link que enviamos antes de entrar." };
    if (error.code === "invalid_credentials" || error.status === 400) return { error: "E-mail ou senha incorretos." };
    // Chave/URL do Supabase errada, projeto pausado ou fora do ar: não é erro de senha.
    console.error("signIn falhou", error.status, error.code, error.message);
    return { error: "Não foi possível conectar ao servidor de login. Verifique a configuração do servidor (variáveis do Supabase) e tente de novo." };
  }
  redirect(safeNext(fd.get("next")));
}

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  const p = creds.extend({ name: z.string().trim().min(1, "Informe seu nome.").max(60) }).safeParse({
    email: fd.get("email"), password: fd.get("password"), name: fd.get("name"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: p.data.email, password: p.data.password,
    options: { data: { display_name: p.data.name }, emailRedirectTo: `${APP_URL}/entrar` },
  });
  if (error) return { error: "Não foi possível criar a conta. Verifique os dados e tente novamente." };
  if (!data.session) return { ok: "Conta criada. Confirme o e-mail que enviamos e depois entre." };
  redirect(safeNext(fd.get("next")));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/entrar");
}

export async function createHousehold(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.string().trim().min(1, "Dê um nome ao núcleo.").max(80).safeParse(fd.get("name"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_household", { p_name: p.data });
  if (error) return { error: "Não foi possível criar o núcleo." };
  redirect("/inicio");
}

export async function inviteMember(hid: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido.")).safeParse(fd.get("email"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invitation", { p_household: hid, p_email: p.data });
  if (error || typeof data !== "string") return { error: "Apenas o titular do núcleo pode convidar." };
  revalidatePath("/familia");
  return { ok: "Convite criado. Envie o link abaixo; ele vale por 7 dias e só funciona para esse e-mail.", link: `${APP_URL}/convite/${data}` };
}

export async function revokeInvitation(id: string) {
  const supabase = await createClient();
  await supabase.rpc("revoke_invitation", { p_invitation: id });
  revalidatePath("/familia");
}

export async function removeMember(hid: string, uid: string) {
  const supabase = await createClient();
  await supabase.rpc("remove_member", { p_household: hid, p_user: uid });
  revalidatePath("/familia");
}

export async function acceptInvitation(token: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) redirect(`/convite/${encodeURIComponent(token)}?erro=1`);
  redirect("/inicio");
}
