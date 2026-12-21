import { AppShell } from "@/components/app-shell";
import { SetupNeeded } from "@/components/setup-needed";
import { isConfigured } from "@/lib/env";
import { signOut } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isConfigured) return <SetupNeeded />;
  const ctx = await getContext();
  return <AppShell household={ctx.household.name} displayName={ctx.displayName} signOut={signOut}>{children}</AppShell>;
}
