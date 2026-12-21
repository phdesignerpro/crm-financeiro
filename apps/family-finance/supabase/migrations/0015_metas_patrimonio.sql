-- PH Family Finance v0.8 — Metas e patrimônio (ativos e dívidas informados à mão, com histórico de valores).
-- Privacidade: metas pessoais só o dono vê; itens de patrimônio pessoais de terceiros só saem por visible_assets()
-- e dependem do compartilhamento "balances" + da privacidade do item. Nada aqui é cotação automática.

-- ───────────── Metas ─────────────
create table public.goals (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  owner_id      uuid not null,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  target_amount bigint not null check (target_amount > 0),
  target_date   date,
  start_date    date not null default (now() at time zone 'America/Sao_Paulo')::date,
  scope         text not null check (scope in ('personal','family')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, household_id),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);
create table public.goal_contributions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  goal_id       uuid not null,
  amount        bigint not null check (amount <> 0),          -- negativo = retirada
  occurred_on   date not null,
  note          text check (char_length(note) <= 120),
  created_by    uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  foreign key (goal_id, household_id) references public.goals(id, household_id)
);
create index goal_contributions_goal_idx on public.goal_contributions(goal_id) where deleted_at is null;
create trigger goals_touch before update on public.goals for each row execute function public.touch_updated_at();
create trigger goals_audit after insert or update or delete on public.goals for each row execute function public.audit_private('owner_id');
create trigger goal_contributions_audit after insert or update or delete on public.goal_contributions for each row execute function public.audit_private('created_by');

-- ───────────── Patrimônio ─────────────
create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  owner_id      uuid not null,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  class         text not null check (class in ('asset','debt')),
  kind          text not null,
  scope         text not null check (scope in ('personal','family')),
  privacy       text not null default 'detail' check (privacy in ('detail','totals_only','hidden')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, household_id),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id),
  constraint assets_kind_ok check (
       (class = 'asset' and kind in ('fixed_income','stocks','funds','crypto','real_estate','vehicle','other'))
    or (class = 'debt'  and kind in ('loan','financing','other_debt'))),
  constraint assets_family_detail check (scope = 'personal' or privacy = 'detail')
);
create table public.asset_values (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  asset_id      uuid not null,
  value_date    date not null,
  value         bigint not null check (value >= 0),
  note          text check (char_length(note) <= 120),
  created_by    uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  unique (asset_id, value_date),
  foreign key (asset_id, household_id) references public.assets(id, household_id)
);
create trigger assets_touch before update on public.assets for each row execute function public.touch_updated_at();
create trigger assets_audit after insert or update or delete on public.assets for each row execute function public.audit_private('owner_id');

-- ───────────── RLS ─────────────
alter table public.goals              enable row level security; alter table public.goals              force row level security;
alter table public.goal_contributions enable row level security; alter table public.goal_contributions force row level security;
alter table public.assets             enable row level security; alter table public.assets             force row level security;
alter table public.asset_values       enable row level security; alter table public.asset_values       force row level security;

create policy goals_select on public.goals for select to authenticated
  using (public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid()));
create policy goal_contributions_select on public.goal_contributions for select to authenticated
  using (deleted_at is null and exists (select 1 from public.goals g where g.id = goal_id and g.household_id = goal_contributions.household_id
         and public.is_member(g.household_id) and (g.scope = 'family' or g.owner_id = auth.uid())));
create policy assets_select on public.assets for select to authenticated
  using (public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid()));
create policy asset_values_select on public.asset_values for select to authenticated
  using (exists (select 1 from public.assets a where a.id = asset_id and a.household_id = asset_values.household_id
         and public.is_member(a.household_id) and (a.scope = 'family' or a.owner_id = auth.uid())));
revoke all on public.goals, public.goal_contributions, public.assets, public.asset_values from anon, authenticated;
grant select on public.goals, public.goal_contributions, public.assets, public.asset_values to authenticated;

-- ───────────── RPCs: metas ─────────────
create function public.create_goal(p_household uuid, p_name text, p_target bigint, p_date date, p_scope text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_scope not in ('personal','family') then raise exception 'escopo inválido'; end if;
  if p_target is null or p_target <= 0 then raise exception 'valor da meta inválido'; end if;
  if p_date is not null and p_date < sp_today then raise exception 'o prazo não pode estar no passado'; end if;
  insert into public.goals(household_id, owner_id, name, target_amount, target_date, scope)
  values (p_household, auth.uid(), btrim(p_name), p_target, p_date, p_scope) returning id into gid;
  return gid;
end $$;

create function public.update_goal(p_goal uuid, p_name text, p_target bigint, p_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_target is null or p_target <= 0 then raise exception 'valor da meta inválido'; end if;
  update public.goals set name = btrim(p_name), target_amount = p_target, target_date = p_date
   where id = p_goal and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'meta não encontrada' using errcode = '42501'; end if;
end $$;

create function public.archive_goal(p_goal uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.goals set archived_at = case when p_archived then now() else null end
   where id = p_goal and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'meta não encontrada' using errcode = '42501'; end if;
end $$;

create function public.add_goal_contribution(p_goal uuid, p_amount bigint, p_date date, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g public.goals; cid uuid; saved bigint; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into g from public.goals where id = p_goal and public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid()) for update;
  if not found then raise exception 'meta não encontrada' using errcode = '42501'; end if;
  if g.archived_at is not null then raise exception 'meta arquivada'; end if;
  if p_amount is null or p_amount = 0 then raise exception 'valor inválido'; end if;
  if p_date is null or p_date > sp_today then raise exception 'a data não pode estar no futuro'; end if;
  select coalesce(sum(amount), 0) into saved from public.goal_contributions where goal_id = g.id and deleted_at is null;
  if saved + p_amount < 0 then raise exception 'a retirada é maior que o valor guardado'; end if;
  insert into public.goal_contributions(household_id, goal_id, amount, occurred_on, note, created_by)
  values (g.household_id, g.id, p_amount, p_date, nullif(btrim(p_note), ''), auth.uid()) returning id into cid;
  return cid;
end $$;

create function public.delete_goal_contribution(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.goal_contributions; g public.goals; rest bigint;
begin
  select * into c from public.goal_contributions where id = p_id and deleted_at is null;
  if not found then raise exception 'aporte não encontrado' using errcode = '42501'; end if;
  select * into g from public.goals where id = c.goal_id and public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid()) for update;
  if not found or not (c.created_by = auth.uid() or g.owner_id = auth.uid()) then raise exception 'aporte não encontrado' using errcode = '42501'; end if;
  select coalesce(sum(amount), 0) into rest from public.goal_contributions where goal_id = g.id and deleted_at is null and id <> c.id;
  if rest < 0 then raise exception 'remover este aporte deixaria o saldo da meta negativo'; end if;
  update public.goal_contributions set deleted_at = now() where id = c.id;
end $$;

-- ───────────── RPCs: patrimônio ─────────────
create function public.create_asset(p_household uuid, p_name text, p_class text, p_kind text, p_scope text, p_privacy text, p_value bigint, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_value is not null and (p_value < 0 or p_date is null or p_date > sp_today) then raise exception 'valor ou data inválidos'; end if;
  insert into public.assets(household_id, owner_id, name, class, kind, scope, privacy)
  values (p_household, auth.uid(), btrim(p_name), p_class, p_kind, p_scope, case when p_scope = 'family' then 'detail' else coalesce(p_privacy, 'detail') end)
  returning id into aid;
  if p_value is not null then
    insert into public.asset_values(household_id, asset_id, value_date, value, created_by) values (p_household, aid, p_date, p_value, auth.uid());
  end if;
  return aid;
end $$;

create function public.update_asset(p_asset uuid, p_name text, p_privacy text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.assets set name = btrim(p_name), privacy = case when scope = 'family' then 'detail' else p_privacy end
   where id = p_asset and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'item não encontrado' using errcode = '42501'; end if;
end $$;

create function public.archive_asset(p_asset uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.assets set archived_at = case when p_archived then now() else null end
   where id = p_asset and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'item não encontrado' using errcode = '42501'; end if;
end $$;

-- Registra (ou corrige, na mesma data) o valor do item. Itens da família: qualquer membro; pessoais: só o dono.
create function public.set_asset_value(p_asset uuid, p_date date, p_value bigint, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.assets; vid uuid; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into a from public.assets where id = p_asset and public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid());
  if not found then raise exception 'item não encontrado' using errcode = '42501'; end if;
  if a.archived_at is not null then raise exception 'item arquivado'; end if;
  if p_value is null or p_value < 0 then raise exception 'valor inválido'; end if;
  if p_date is null or p_date > sp_today then raise exception 'a data não pode estar no futuro'; end if;
  insert into public.asset_values(household_id, asset_id, value_date, value, note, created_by)
  values (a.household_id, a.id, p_date, p_value, nullif(btrim(p_note), ''), auth.uid())
  on conflict (asset_id, value_date) do update set value = excluded.value, note = excluded.note, created_by = auth.uid()
  returning id into vid;
  return vid;
end $$;

create function public.delete_asset_value(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.asset_values;
begin
  select v2.* into v from public.asset_values v2 join public.assets a on a.id = v2.asset_id
   where v2.id = p_id and public.is_member(a.household_id) and (a.scope = 'family' or a.owner_id = auth.uid());
  if not found then raise exception 'registro não encontrado' using errcode = '42501'; end if;
  delete from public.asset_values where id = v.id;
end $$;

-- Itens que o chamador pode ver, já mascarados. Itens pessoais de terceiros: só com compartilhamento "balances"
-- (totais ou detalhe) e se o item não estiver oculto; sem "detalhe" (ou com privacidade "só o total") vêm sem nome e tipo.
create function public.visible_assets(p_household uuid)
returns table(id uuid, owner_id uuid, name text, class text, kind text, scope text, privacy text, masked boolean, value bigint, value_date date)
language sql stable security definer set search_path = public as $$
  select x.id, x.owner_id,
         case when x.mk then null else x.name end,
         x.class,
         case when x.mk then (case when x.class = 'asset' then 'other' else 'other_debt' end) else x.kind end,
         x.scope, x.privacy, x.mk, lv.value, lv.value_date
  from (
    select a.*, (a.scope = 'personal' and a.owner_id <> auth.uid()
                 and (a.privacy = 'totals_only' or public.grant_level(a.household_id, a.owner_id, auth.uid(), 'balances') <> 'detail')) as mk
    from public.assets a
    where a.household_id = p_household and public.is_member(p_household) and a.archived_at is null
      and (a.scope = 'family' or a.owner_id = auth.uid()
           or (a.privacy <> 'hidden' and public.grant_level(a.household_id, a.owner_id, auth.uid(), 'balances') in ('totals','detail')))
  ) x
  left join lateral (
    select v.value, v.value_date from public.asset_values v
     where v.asset_id = x.id and v.value_date <= (now() at time zone 'America/Sao_Paulo')::date
     order by v.value_date desc limit 1
  ) lv on true
  order by x.class, x.created_at;
$$;

-- Evolução mensal (fim de cada mês; o mês atual vale até hoje) dos itens visíveis, agrupada por dono/escopo/classe.
-- Meses sem nenhum valor registrado não entram. Itens arquivados contam nos meses anteriores ao arquivamento.
create function public.asset_history(p_household uuid, p_months int default 12)
returns table(month date, owner_id uuid, scope text, class text, total bigint)
language sql stable security definer set search_path = public as $$
  with params as (select (now() at time zone 'America/Sao_Paulo')::date as today, least(greatest(coalesce(p_months, 12), 1), 36) as n),
  ends as (
    select least((date_trunc('month', pr.today) - make_interval(months => g.i) + interval '1 month - 1 day')::date, pr.today) as me
    from params pr, generate_series(0, (select n from params) - 1) as g(i)
  )
  select date_trunc('month', e.me)::date, a.owner_id, a.scope, a.class, sum(lv.value)::bigint
  from ends e
  join public.assets a on a.household_id = p_household and public.is_member(p_household)
       and (a.archived_at is null or e.me < (a.archived_at at time zone 'America/Sao_Paulo')::date)
       and (a.scope = 'family' or a.owner_id = auth.uid()
            or (a.privacy <> 'hidden' and public.grant_level(a.household_id, a.owner_id, auth.uid(), 'balances') in ('totals','detail')))
  join lateral (
    select v.value from public.asset_values v where v.asset_id = a.id and v.value_date <= e.me order by v.value_date desc limit 1
  ) lv on true
  group by 1, 2, 3, 4
  order by 1;
$$;

revoke all on function public.create_goal(uuid, text, bigint, date, text), public.update_goal(uuid, text, bigint, date), public.archive_goal(uuid, boolean),
  public.add_goal_contribution(uuid, bigint, date, text), public.delete_goal_contribution(uuid),
  public.create_asset(uuid, text, text, text, text, text, bigint, date), public.update_asset(uuid, text, text), public.archive_asset(uuid, boolean),
  public.set_asset_value(uuid, date, bigint, text), public.delete_asset_value(uuid), public.visible_assets(uuid), public.asset_history(uuid, int) from public, anon;
grant execute on function public.create_goal(uuid, text, bigint, date, text), public.update_goal(uuid, text, bigint, date), public.archive_goal(uuid, boolean),
  public.add_goal_contribution(uuid, bigint, date, text), public.delete_goal_contribution(uuid),
  public.create_asset(uuid, text, text, text, text, text, bigint, date), public.update_asset(uuid, text, text), public.archive_asset(uuid, boolean),
  public.set_asset_value(uuid, date, bigint, text), public.delete_asset_value(uuid), public.visible_assets(uuid), public.asset_history(uuid, int) to authenticated;
