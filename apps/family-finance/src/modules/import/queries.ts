import { createClient } from "@/lib/supabase/server";

export type Batch = { id: string; source: "csv" | "ofx" | "pdf"; fileName: string; imported: number; duplicates: number; createdAt: string; undone: boolean; targetId: string };

export async function getBatches(householdId: string): Promise<Batch[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("import_batches").select("id, source, file_name, imported, duplicates, created_at, undone_at, account_id, card_id")
    .eq("household_id", householdId).order("created_at", { ascending: false }).limit(30);
  return (data ?? []).map((b) => ({
    id: b.id as string, source: b.source as Batch["source"], fileName: b.file_name as string, imported: Number(b.imported), duplicates: Number(b.duplicates),
    createdAt: b.created_at as string, undone: b.undone_at !== null, targetId: (b.account_id ?? b.card_id) as string,
  }));
}
