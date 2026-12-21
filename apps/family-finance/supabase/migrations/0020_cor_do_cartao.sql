-- v0.11.2: cor do cartão (para lembrar as cores do banco). Só aparência.
alter table public.credit_cards
  add column color text not null default '#375AD6' check (color ~ '^#[0-9A-Fa-f]{6}$');

-- Só o dono do cartão muda a cor (a leitura segue a RLS que já existia: só o dono lê o cartão).
create function public.set_card_color(p_card uuid, p_color text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'cor inválida' using errcode = '22023'; end if;
  update public.credit_cards set color = upper(p_color)
   where id = p_card and owner_id = auth.uid() and public.is_member(household_id);
  if not found then raise exception 'cartão não encontrado' using errcode = '42501'; end if;
end $$;
revoke all on function public.set_card_color(uuid, text) from public, anon;
grant execute on function public.set_card_color(uuid, text) to authenticated;
