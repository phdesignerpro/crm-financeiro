-- PH Family Finance v0.4 — Orçamentos por categoria (familiar e individual) com histórico de ajustes.
-- Um limite vale "a partir do mês" informado até o próximo ajuste. limit_amount nulo = sem limite a partir dali.

create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  scope         text not null check (scope in ('household','member')),
  member_id     uuid,
  category_id   uuid not null,
  month         date not null check (month = date_trunc('month', month)::date),
  limit_amount  bigint check (limit_amount is null or limit_amount >= 0),
  created_by    uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((scope = 'household' and member_id is null) or (scope = 'member' and member_id is not null)),
  foreign key (household_id, member_id)   references public.household_members(household_id, user_id),
  foreign key (category_id, household_id) references public.categories(id, household_id)
);
create unique index budgets_unique on public.budgets
  (household_id, scope, coalesce(member_id, '00000000-0000-0000-0000-000000000000'::uuid), category_id, month);
create index budgets_lookup on public.budgets(household_id, category_id, month);

create trigger budgets_touch before update on public.budgets for each row execute function public.touch_updated_at();
-- orçamento individual é privado ao dono, inclusive no histórico de auditoria
create trigger budgets_audit after insert or update or delete on public.budgets
  for each row execute function public.audit_private('member_id');

create function public.set_budget(p_household uuid, p_scope text, p_category uuid, p_month date, p_amount bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', p_month)::date; mid uuid; bid uuid;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_scope not in ('household','member') then raise exception 'escopo inválido'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'limite inválido'; end if;
  if not exists (select 1 from public.categories c where c.id = p_category and c.household_id = p_household and c.kind = 'expense') then
    raise exception 'categoria inválida';
  end if;
  mid := case when p_scope = 'member' then auth.uid() end;
  update public.budgets set limit_amount = p_amount
   where household_id = p_household and scope = p_scope and member_id is not distinct from mid and category_id = p_category and month = m
   returning id into bid;
  if bid is null then
    insert into public.budgets(household_id, scope, member_id, category_id, month, limit_amount, created_by)
    values (p_household, p_scope, mid, p_category, m, p_amount, auth.uid()) returning id into bid;
  end if;
  return bid;
end $$;

alter table public.budgets enable row level security;
alter table public.budgets force row level security;
create policy budgets_select on public.budgets for select to authenticated
  using (public.is_member(household_id) and (scope = 'household' or member_id = auth.uid()));
revoke all on public.budgets from anon, authenticated;
grant select on public.budgets to authenticated;
revoke all on function public.set_budget(uuid, text, uuid, date, bigint) from public, anon;
grant execute on function public.set_budget(uuid, text, uuid, date, bigint) to authenticated;
