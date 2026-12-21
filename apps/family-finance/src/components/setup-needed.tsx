export function SetupNeeded() {
  return (
    <main className="mx-auto grid max-w-xl gap-3 p-6">
      <h1 className="font-display text-2xl font-semibold">Falta configurar o Supabase</h1>
      <p className="text-muted">
        Copie <code>.env.example</code> para <code>.env.local</code>, preencha <code>NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, aplique as migrações em <code>supabase/migrations</code> e reinicie o servidor.
      </p>
    </main>
  );
}
