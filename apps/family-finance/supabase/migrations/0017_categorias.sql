-- v0.9.1: gerenciar categorias (criar, renomear, juntar, excluir) e trocar a categoria de vários lançamentos de uma vez.
-- Categorias são do núcleo: qualquer membro gerencia, e "juntar" vale para todos os lançamentos do núcleo.

create function public.create_category(p_household uuid, p_parent uuid, p_name text, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_kind not in ('expense','income') then raise exception 'tipo inválido'; end if;
  if char_length(nm) not between 1 and 60 then raise exception 'nome inválido'; end if;
  if p_parent is not null and not exists (select 1 from public.categories c where c.id = p_parent and c.household_id = p_household and c.parent_id is null and c.kind = p_kind) then
    raise exception 'categoria-mãe inválida';
  end if;
  insert into public.categories(household_id, parent_id, name, kind, is_system) values (p_household, p_parent, nm, p_kind, false) returning id into cid;
  return cid;
end $$;

-- Renomeia qualquer categoria do núcleo, inclusive as padrão.
create function public.rename_category(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text := btrim(coalesce(p_name, ''));
begin
  if char_length(nm) not between 1 and 60 then raise exception 'nome inválido'; end if;
  update public.categories set name = nm where id = p_id and public.is_member(household_id);
  if not found then raise exception 'categoria não encontrada' using errcode = '42501'; end if;
end $$;

-- Move tudo da categoria "from" para "to" (mesmo núcleo e mesmo tipo) e apaga "from". Devolve quantos lançamentos foram movidos.
create function public.merge_category(p_from uuid, p_to uuid) returns int
language plpgsql security definer set search_path = public as $$
declare f public.categories; t public.categories; moved int;
begin
  select * into f from public.categories where id = p_from and public.is_member(household_id);
  select * into t from public.categories where id = p_to and household_id = f.household_id;
  if f.id is null or t.id is null then raise exception 'categoria não encontrada' using errcode = '42501'; end if;
  if f.id = t.id then raise exception 'escolha categorias diferentes'; end if;
  if f.kind <> t.kind then raise exception 'só dá para juntar categorias do mesmo tipo'; end if;
  if exists (select 1 from public.categories c where c.parent_id = f.id) then raise exception 'esta categoria tem subcategorias: junte ou mova-as antes'; end if;
  update public.transactions set category_id = t.id where category_id = f.id and household_id = f.household_id;
  get diagnostics moved = row_count;
  -- orçamentos: o do destino prevalece quando já existe para o mesmo mês/escopo
  delete from public.budgets b where b.category_id = f.id and exists (
    select 1 from public.budgets x where x.category_id = t.id and x.household_id = b.household_id and x.scope = b.scope
       and x.member_id is not distinct from b.member_id and x.month = b.month);
  update public.budgets set category_id = t.id where category_id = f.id;
  delete from public.category_classes where category_id = f.id;
  delete from public.categories where id = f.id;
  return moved;
end $$;

-- Só exclui categoria sem uso (nenhum lançamento, nem excluído; nenhum orçamento; sem subcategorias). Para as demais, use "juntar".
create function public.delete_category(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.categories;
begin
  select * into c from public.categories where id = p_id and public.is_member(household_id);
  if not found then raise exception 'categoria não encontrada' using errcode = '42501'; end if;
  if exists (select 1 from public.transactions where category_id = c.id) or exists (select 1 from public.budgets where category_id = c.id)
     or exists (select 1 from public.categories where parent_id = c.id) then
    raise exception 'categoria em uso: junte com outra em vez de excluir';
  end if;
  delete from public.categories where id = c.id;
end $$;

-- Troca a categoria de vários lançamentos (só os seus, pela mesma regra de editar). p_category nulo = sem categoria.
-- Devolve quantos foram alterados; lançamentos de tipo diferente do da categoria são ignorados.
create function public.set_transactions_category(p_ids uuid[], p_category uuid) returns int
language plpgsql security definer set search_path = public as $$
declare cat public.categories; n int;
begin
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then raise exception 'seleção inválida'; end if;
  if p_category is not null then
    select * into cat from public.categories where id = p_category and public.is_member(household_id);
    if not found then raise exception 'categoria não encontrada' using errcode = '42501'; end if;
  end if;
  update public.transactions t set category_id = p_category
   where t.id = any(p_ids) and t.deleted_at is null and public.is_member(t.household_id)
     and (t.created_by = auth.uid() or t.beneficiary = auth.uid())
     and (p_category is null or (t.household_id = cat.household_id and t.kind = cat.kind));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.create_category(uuid, uuid, text, text), public.rename_category(uuid, text), public.merge_category(uuid, uuid),
  public.delete_category(uuid), public.set_transactions_category(uuid[], uuid) from public, anon;
grant execute on function public.create_category(uuid, uuid, text, text), public.rename_category(uuid, text), public.merge_category(uuid, uuid),
  public.delete_category(uuid), public.set_transactions_category(uuid[], uuid) to authenticated;
