-- v0.12: reserva de emergência = contas e investimentos que o dono marca como "reserva" + configuração por pessoa.
-- Nada é movido: a marcação só diz "este dinheiro é a minha reserva" (e tira a conta do "Disponível de verdade").
alter table public.accounts add column is_reserve boolean not null default false;
alter table public.assets   add column is_reserve boolean not null default false;

create table public.reserve_settings (
  household_id         uuid not null references public.households(id) on delete cascade,
  user_id              uuid not null,
  target_months        smallint not null default 6 check (target_months in (3, 6, 9, 12)),
  essential_monthly    bigint check (essential_monthly is null or essential_monthly >= 0),   -- nulo = usar a média dos gastos
  monthly_contribution bigint not null default 0 check (monthly_contribution >= 0),
  location             text check (char_length(location) <= 80),
  updated_at           timestamptz not null default now(),
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members(household_id, user_id)
);
alter table public.reserve_settings enable row level security;
alter table public.reserve_settings force row level security;
create policy reserve_settings_select on public.reserve_settings for select to authenticated using (user_id = auth.uid() and public.is_member(household_id));
revoke all on public.reserve_settings from anon, authenticated;
grant select on public.reserve_settings to authenticated;

create function public.set_reserve_settings(p_household uuid, p_months int, p_essential bigint, p_contribution bigint, p_location text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_months not in (3, 6, 9, 12) then raise exception 'meta inválida' using errcode = '22023'; end if;
  if p_essential is not null and p_essential < 0 then raise exception 'custo essencial inválido' using errcode = '22023'; end if;
  if p_contribution is null or p_contribution < 0 then raise exception 'aporte inválido' using errcode = '22023'; end if;
  insert into public.reserve_settings(household_id, user_id, target_months, essential_monthly, monthly_contribution, location)
  values (p_household, auth.uid(), p_months, p_essential, p_contribution, nullif(btrim(p_location), ''))
  on conflict (household_id, user_id) do update
    set target_months = excluded.target_months, essential_monthly = excluded.essential_monthly,
        monthly_contribution = excluded.monthly_contribution, location = excluded.location, updated_at = now();
end $$;

-- Só o dono marca a própria conta / o próprio item. Dívida não é reserva.
create function public.set_account_reserve(p_account uuid, p_flag boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.accounts set is_reserve = coalesce(p_flag, false)
   where id = p_account and owner_id = auth.uid() and archived_at is null and public.is_member(household_id);
  if not found then raise exception 'conta não encontrada' using errcode = '42501'; end if;
end $$;
create function public.set_asset_reserve(p_asset uuid, p_flag boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.assets set is_reserve = coalesce(p_flag, false)
   where id = p_asset and owner_id = auth.uid() and class = 'asset' and archived_at is null and public.is_member(household_id);
  if not found then raise exception 'item não encontrado' using errcode = '42501'; end if;
end $$;
revoke all on function public.set_reserve_settings(uuid, int, bigint, bigint, text), public.set_account_reserve(uuid, boolean), public.set_asset_reserve(uuid, boolean) from public, anon;
grant execute on function public.set_reserve_settings(uuid, int, bigint, bigint, text), public.set_account_reserve(uuid, boolean), public.set_asset_reserve(uuid, boolean) to authenticated;
