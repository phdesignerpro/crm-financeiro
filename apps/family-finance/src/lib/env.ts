/** Variáveis públicas. Chaves secretas (service_role, IA, WhatsApp) nunca são lidas aqui. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
