-- PH Family Finance v0.9 — Assistente financeiro: classificação de gastos (essencial / flexível / supérfluo) e cota de IA do assistente.

-- Cota mensal do assistente (mesma reserva atômica das demais leituras de IA, em recurso separado).
alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check check (feature in ('receipt','invoice_pdf','assistant'));

-- Classificação por categoria, compartilhada pelo núcleo. Sem linha = vale o padrão do app (pelo nome da categoria).
create table public.category_classes (
  household_id   uuid not null references public.households(id) on delete cascade,
  category_id    uuid not null,
  spending_class text not null check (spending_class in ('essential','flexible','superfluous')),
  updated_by     uuid not null references auth.users(id),
  updated_at     timestamptz not null default now(),
  primary key (household_id, category_id),
  foreign key (category_id, household_id) references public.categories(id, household_id) on delete cascade
);
alter table public.category_classes enable row level security;
alter table public.category_classes force row level security;
create policy category_classes_select on public.category_classes for select to authenticated using (public.is_member(household_id));
revoke all on public.category_classes from anon, authenticated;
grant select on public.category_classes to authenticated;

-- p_class nulo volta ao padrão do app.
create function public.set_category_class(p_household uuid, p_category uuid, p_class text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if not exists (select 1 from public.categories c where c.id = p_category and c.household_id = p_household and c.kind = 'expense') then
    raise exception 'categoria inválida';
  end if;
  if p_class is null then
    delete from public.category_classes where household_id = p_household and category_id = p_category;
  else
    if p_class not in ('essential','flexible','superfluous') then raise exception 'classe inválida'; end if;
    insert into public.category_classes(household_id, category_id, spending_class, updated_by)
    values (p_household, p_category, p_class, auth.uid())
    on conflict (household_id, category_id) do update set spending_class = excluded.spending_class, updated_by = auth.uid(), updated_at = now();
  end if;
end $$;
revoke all on function public.set_category_class(uuid, uuid, text) from public, anon;
grant execute on function public.set_category_class(uuid, uuid, text) to authenticated;
