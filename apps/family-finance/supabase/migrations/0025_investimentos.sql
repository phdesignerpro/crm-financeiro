-- v1.6: módulo Investimentos (carteira com valor aplicado, valor atual, aportes e resgates).
-- Independente da tabela `assets` (Patrimônio), que continua no banco com os dados que tiver, sem tela.
-- Aportes e resgates NÃO mexem em contas: é um controle da carteira.

create table public.investments (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  owner_id      uuid not null,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  institution   text check (char_length(institution) <= 60),
  category      text not null check (category in ('reserva','cdb','tesouro','renda_fixa','acoes','fiis','etfs','cripto','previdencia','outros')),
  objective     text check (char_length(objective) <= 80),
  liquidity     text not null check (liquidity in ('diaria','d1','d30','vencimento','baixa')),
  maturity      date,
  rate_label    text check (char_length(rate_label) <= 60),
  scope         text not null check (scope in ('personal','family')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, household_id),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);

-- kind: aporte (entra dinheiro; aplicado e atual sobem), resgate (sai dinheiro; aplicado cai na proporção) e
-- valor (atualiza o valor atual, ex.: rendimento do mês; amount = novo valor atual).
alter table public.investments add column is_reserve boolean not null default false;

create table public.investment_moves (
  id            uuid primary key default gen_random_uuid(),
  seq           bigint generated always as identity,
  household_id  uuid not null references public.households(id) on delete cascade,
  investment_id uuid not null,
  kind          text not null check (kind in ('aporte','resgate','valor')),
  amount        bigint not null,
  occurred_on   date not null,
  note          text check (char_length(note) <= 120),
  created_by    uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check ((kind = 'valor' and amount >= 0) or (kind <> 'valor' and amount > 0)),
  foreign key (investment_id, household_id) references public.investments(id, household_id)
);
create index investment_moves_inv_idx on public.investment_moves(investment_id) where deleted_at is null;
create trigger investments_touch before update on public.investments for each row execute function public.touch_updated_at();
create trigger investments_audit after insert or update or delete on public.investments for each row execute function public.audit_private('owner_id');
create trigger investment_moves_audit after insert or update or delete on public.investment_moves for each row execute function public.audit_private('created_by');

alter table public.investments      enable row level security; alter table public.investments      force row level security;
alter table public.investment_moves enable row level security; alter table public.investment_moves force row level security;
create policy investments_select on public.investments for select to authenticated
  using (public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid()));
create policy investment_moves_select on public.investment_moves for select to authenticated
  using (deleted_at is null and exists (select 1 from public.investments i where i.id = investment_id and i.household_id = investment_moves.household_id
         and public.is_member(i.household_id) and (i.scope = 'family' or i.owner_id = auth.uid())));
revoke all on public.investments, public.investment_moves from anon, authenticated;
grant select on public.investments, public.investment_moves to authenticated;

create function public.create_investment(p_household uuid, p_name text, p_institution text, p_category text, p_objective text, p_liquidity text,
  p_maturity date, p_rate text, p_scope text, p_applied bigint, p_current bigint, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare iid uuid; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_scope not in ('personal','family') then raise exception 'escopo inválido' using errcode = '22023'; end if;
  if p_applied is null or p_applied <= 0 then raise exception 'valor aplicado inválido' using errcode = '22023'; end if;
  if p_current is not null and p_current < 0 then raise exception 'valor atual inválido' using errcode = '22023'; end if;
  if p_date is null or p_date > sp_today or p_date < date '1990-01-01' then raise exception 'data inválida' using errcode = '22023'; end if;
  insert into public.investments(household_id, owner_id, name, institution, category, objective, liquidity, maturity, rate_label, scope)
  values (p_household, auth.uid(), btrim(p_name), nullif(btrim(p_institution), ''), p_category, nullif(btrim(p_objective), ''), p_liquidity,
          p_maturity, nullif(btrim(p_rate), ''), p_scope) returning id into iid;
  insert into public.investment_moves(household_id, investment_id, kind, amount, occurred_on, created_by) values (p_household, iid, 'aporte', p_applied, p_date, auth.uid());
  if p_current is not null and p_current <> p_applied then
    insert into public.investment_moves(household_id, investment_id, kind, amount, occurred_on, created_by) values (p_household, iid, 'valor', p_current, p_date, auth.uid());
  end if;
  return iid;
end $$;

create function public.update_investment(p_id uuid, p_name text, p_institution text, p_category text, p_objective text, p_liquidity text, p_maturity date, p_rate text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.investments set name = btrim(p_name), institution = nullif(btrim(p_institution), ''), category = p_category,
         objective = nullif(btrim(p_objective), ''), liquidity = p_liquidity, maturity = p_maturity, rate_label = nullif(btrim(p_rate), '')
   where id = p_id and owner_id = auth.uid() and archived_at is null and public.is_member(household_id);
  if not found then raise exception 'investimento não encontrado' using errcode = '42501'; end if;
end $$;

create function public.archive_investment(p_id uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.investments set archived_at = case when p_archived then now() else null end
   where id = p_id and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'investimento não encontrado' using errcode = '42501'; end if;
end $$;

-- Investimento da família: qualquer membro movimenta; pessoal: só o dono.
create function public.add_investment_move(p_id uuid, p_kind text, p_amount bigint, p_date date, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.investments; mid uuid; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into i from public.investments where id = p_id and public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid());
  if not found then raise exception 'investimento não encontrado' using errcode = '42501'; end if;
  if i.archived_at is not null then raise exception 'investimento excluído' using errcode = '22023'; end if;
  if p_kind not in ('aporte','resgate','valor') then raise exception 'tipo inválido' using errcode = '22023'; end if;
  if p_amount is null or (p_kind = 'valor' and p_amount < 0) or (p_kind <> 'valor' and p_amount <= 0) then raise exception 'valor inválido' using errcode = '22023'; end if;
  if p_date is null or p_date > sp_today or p_date < date '1990-01-01' then raise exception 'data inválida' using errcode = '22023'; end if;
  insert into public.investment_moves(household_id, investment_id, kind, amount, occurred_on, note, created_by)
  values (i.household_id, i.id, p_kind, p_amount, p_date, nullif(btrim(p_note), ''), auth.uid()) returning id into mid;
  return mid;
end $$;

create function public.delete_investment_move(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.investment_moves; i public.investments;
begin
  select * into m from public.investment_moves where id = p_id and deleted_at is null;
  if not found then raise exception 'movimentação não encontrada' using errcode = '42501'; end if;
  select * into i from public.investments where id = m.investment_id and public.is_member(household_id) and (scope = 'family' or owner_id = auth.uid());
  if not found or not (m.created_by = auth.uid() or i.owner_id = auth.uid()) then raise exception 'movimentação não encontrada' using errcode = '42501'; end if;
  update public.investment_moves set deleted_at = now() where id = m.id;
end $$;

-- Reserva de emergência: só o dono marca o próprio investimento (nada é movido).
create function public.set_investment_reserve(p_id uuid, p_flag boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.investments set is_reserve = coalesce(p_flag, false)
   where id = p_id and owner_id = auth.uid() and archived_at is null and public.is_member(household_id);
  if not found then raise exception 'investimento não encontrado' using errcode = '42501'; end if;
end $$;

revoke all on function public.set_investment_reserve(uuid, boolean) from public, anon;
grant execute on function public.set_investment_reserve(uuid, boolean) to authenticated;

revoke all on function public.create_investment(uuid, text, text, text, text, text, date, text, text, bigint, bigint, date),
  public.update_investment(uuid, text, text, text, text, text, date, text), public.archive_investment(uuid, boolean),
  public.add_investment_move(uuid, text, bigint, date, text), public.delete_investment_move(uuid) from public, anon;
grant execute on function public.create_investment(uuid, text, text, text, text, text, date, text, text, bigint, bigint, date),
  public.update_investment(uuid, text, text, text, text, text, date, text), public.archive_investment(uuid, boolean),
  public.add_investment_move(uuid, text, bigint, date, text), public.delete_investment_move(uuid) to authenticated;
