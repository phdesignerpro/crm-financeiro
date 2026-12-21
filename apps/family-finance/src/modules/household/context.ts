import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Member = { user_id: string; role: "owner" | "member"; display_name: string };
export type Household = { id: string; name: string };
export type AppContext = {
  userId: string;
  email: string;
  displayName: string;
  household: Household;
  role: "owner" | "member";
  members: Member[];
};

/** Usuário + núcleo atual. Sem login vai para /entrar; sem núcleo vai para /bem-vindo. */
export const getContext = cache(async (): Promise<AppContext> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/entrar");

  const { data: mine } = await supabase
    .from("household_members")
    .select("household_id, role, joined_at, households(id, name)")
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true })
    .limit(1);
  const row = mine?.[0] as unknown as { role: "owner" | "member"; households: Household | Household[] } | undefined;
  const household = Array.isArray(row?.households) ? row?.households[0] : row?.households;
  if (!row || !household) redirect("/bem-vindo");

  const { data: ms } = await supabase
    .from("household_members")
    .select("user_id, role")
    .eq("household_id", household.id)
    .eq("status", "active");
  const ids = (ms ?? []).map((m) => m.user_id as string);
  const { data: profs } = await supabase.from("profiles").select("user_id, display_name").in("user_id", ids);
  const names = new Map((profs ?? []).map((p) => [p.user_id as string, p.display_name as string]));
  const members: Member[] = (ms ?? []).map((m) => ({
    user_id: m.user_id as string,
    role: m.role as "owner" | "member",
    display_name: names.get(m.user_id as string) ?? "Membro",
  }));
  return {
    userId: auth.user.id,
    email: auth.user.email ?? "",
    displayName: names.get(auth.user.id) ?? "Você",
    household,
    role: row.role,
    members,
  };
});
