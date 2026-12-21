-- v0.11: metas com prioridade, categoria e aporte mensal planejado (só informativo: nada sai das contas).
alter table public.goals
  add column priority        text   not null default 'medium' check (priority in ('high','medium','low')),
  add column category        text   not null default 'other'  check (category in ('travel','home','vehicle','education','family','retirement','reserve','other')),
  add column planned_monthly bigint not null default 0 check (planned_monthly >= 0);

-- Só o dono da meta altera o plano (mesma regra de update_goal). A RLS de leitura de goals não muda.
create function public.set_goal_plan(p_goal uuid, p_priority text, p_category text, p_planned bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_priority not in ('high','medium','low') then raise exception 'prioridade inválida' using errcode = '22023'; end if;
  if p_category not in ('travel','home','vehicle','education','family','retirement','reserve','other') then raise exception 'categoria inválida' using errcode = '22023'; end if;
  if p_planned is null or p_planned < 0 then raise exception 'aporte planejado inválido' using errcode = '22023'; end if;
  update public.goals set priority = p_priority, category = p_category, planned_monthly = p_planned
   where id = p_goal and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'meta não encontrada' using errcode = '42501'; end if;
end $$;
revoke all on function public.set_goal_plan(uuid, text, text, bigint) from public, anon;
grant execute on function public.set_goal_plan(uuid, text, text, bigint) to authenticated;
