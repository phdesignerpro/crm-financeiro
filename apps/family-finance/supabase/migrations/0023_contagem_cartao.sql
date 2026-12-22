-- v1.3: como contar o cartão nos totais do mês — pela data da compra ('purchase') ou pelo vencimento da fatura ('due').
-- Preferência de cada pessoa (por núcleo). Sem linha = 'purchase' (o comportamento anterior). Só a própria pessoa lê e grava; não altera nenhum lançamento.
create table public.user_prefs (
  household_id     uuid not null references public.households(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  card_month_basis text not null default 'purchase' check (card_month_basis in ('purchase', 'due')),
  updated_at       timestamptz not null default now(),
  primary key (household_id, user_id)
);
alter table public.user_prefs enable row level security;
alter table public.user_prefs force row level security;
create policy user_prefs_select on public.user_prefs for select to authenticated using (user_id = auth.uid());
revoke all on public.user_prefs from anon, authenticated;
grant select on public.user_prefs to authenticated;

create function public.set_card_month_basis(p_household uuid, p_basis text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_basis not in ('purchase', 'due') then raise exception 'opção inválida' using errcode = '22023'; end if;
  insert into public.user_prefs(household_id, user_id, card_month_basis) values (p_household, auth.uid(), p_basis)
  on conflict (household_id, user_id) do update set card_month_basis = excluded.card_month_basis, updated_at = now();
end $$;
revoke all on function public.set_card_month_basis(uuid, text) from public, anon;
grant execute on function public.set_card_month_basis(uuid, text) to authenticated;
