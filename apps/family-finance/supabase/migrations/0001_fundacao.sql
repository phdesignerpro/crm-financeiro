-- PH Family Finance v0.1 — Fundação: núcleos familiares, membros, convites,
-- permissões de compartilhamento e auditoria, tudo com Row Level Security.

-- ───────────── Tabelas ─────────────
create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  timezone    text not null default 'America/Sao_Paulo',
  currency    char(3) not null default 'BRL',
  created_by  uuid not null references auth.users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table public.profiles (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  display_name      text not null check (char_length(btrim(display_name)) between 1 and 60),
  phone_e164        text unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  phone_verified_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null check (role in ('owner','member')),
  status       text not null default 'active' check (status in ('active','removed')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members(user_id) where status = 'active';

create table public.invitations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email        text not null check (email = lower(email) and email like '%_@_%'),
  token_hash   text not null unique,
  invited_by   uuid not null references auth.users(id),
  expires_at   timestamptz not null,
  accepted_by  uuid references auth.users(id),
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index invitations_household_idx on public.invitations(household_id);

create table public.sharing_grants (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  grantor_id   uuid not null,
  grantee_id   uuid not null,
  scope        text not null check (scope in ('balances','transactions','investments','goals')),
  level        text not null check (level in ('none','totals','detail')),
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (grantor_id <> grantee_id),
  foreign key (household_id, grantor_id) references public.household_members(household_id, user_id) on delete cascade,
  foreign key (household_id, grantee_id) references public.household_members(household_id, user_id) on delete cascade,
  unique (household_id, grantor_id, grantee_id, scope)
);

create table public.audit_log (
  id           bigint generated always as identity primary key,
  household_id uuid,
  actor_id     uuid,
  entity       text not null,
  entity_id    text,
  action       text not null,
  before       jsonb,
  after        jsonb,
  at           timestamptz not null default now()
);
create index audit_log_household_idx on public.audit_log(household_id, at desc);

-- ───────────── Funções auxiliares ─────────────
create function public.is_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'
  );
$$;

create function public.is_owner(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active' and m.role = 'owner'
  );
$$;

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger households_touch before update on public.households for each row execute function public.touch_updated_at();
create trigger profiles_touch   before update on public.profiles   for each row execute function public.touch_updated_at();
create trigger grants_touch     before update on public.sharing_grants for each row execute function public.touch_updated_at();

-- household_id é imutável
create function public.forbid_household_change() returns trigger language plpgsql as $$
begin
  if new.household_id is distinct from old.household_id then
    raise exception 'household_id é imutável';
  end if;
  return new;
end $$;
create trigger grants_household_immutable before update on public.sharing_grants for each row execute function public.forbid_household_change();

-- Perfil criado automaticamente para cada novo usuário do Auth
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(user_id, display_name)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1), 'Usuário'), 60));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Auditoria genérica (gravada por trigger; imutável para qualquer usuário de aplicação)
create function public.audit_row() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; o jsonb; hid uuid;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  hid := coalesce((r->>'household_id')::uuid, case when tg_table_name = 'households' then (r->>'id')::uuid end);
  insert into public.audit_log(household_id, actor_id, entity, entity_id, action, before, after)
  values (hid, auth.uid(), tg_table_name, coalesce(r->>'id', r->>'user_id'), lower(tg_op),
          o - 'token_hash', case when tg_op = 'DELETE' then null else r - 'token_hash' end);
  return null;
end $$;
create trigger households_audit        after insert or update or delete on public.households        for each row execute function public.audit_row();
create trigger household_members_audit after insert or update or delete on public.household_members for each row execute function public.audit_row();
create trigger sharing_grants_audit    after insert or update or delete on public.sharing_grants    for each row execute function public.audit_row();
create trigger invitations_audit       after insert or update or delete on public.invitations       for each row execute function public.audit_row();

create function public.audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'audit_log é imutável'; end $$;
create trigger audit_log_no_update before update or delete on public.audit_log for each row execute function public.audit_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log for each statement execute function public.audit_immutable();

-- ───────────── RPCs (únicas portas de escrita para núcleos, membros e convites) ─────────────
create function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado' using errcode = '28000'; end if;
  insert into public.households(name, created_by) values (btrim(p_name), auth.uid()) returning id into hid;
  insert into public.household_members(household_id, user_id, role) values (hid, auth.uid(), 'owner');
  return hid;
end $$;

-- Retorna o token em texto puro UMA vez; só o hash SHA-256 é armazenado.
create function public.create_invitation(p_household uuid, p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if not public.is_owner(p_household) then raise exception 'apenas o titular do núcleo pode convidar' using errcode = '42501'; end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.invitations(household_id, email, token_hash, invited_by, expires_at)
  values (p_household, lower(btrim(p_email)), encode(sha256(convert_to(tok, 'UTF8')), 'hex'), auth.uid(), now() + interval '7 days');
  return tok;
end $$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  select household_id into hid from public.invitations where id = p_invitation;
  if hid is null or not public.is_owner(hid) then raise exception 'convite não encontrado' using errcode = '42501'; end if;
  update public.invitations set revoked_at = now() where id = p_invitation and accepted_at is null and revoked_at is null;
end $$;

create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = public, auth as $$
declare inv public.invitations; uemail text;
begin
  if auth.uid() is null then raise exception 'não autenticado' using errcode = '28000'; end if;
  select * into inv from public.invitations
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found or inv.accepted_at is not null or inv.revoked_at is not null or inv.expires_at < now() then
    raise exception 'convite inválido ou expirado' using errcode = 'P0002';
  end if;
  select lower(email) into uemail from auth.users where id = auth.uid();
  if uemail is distinct from inv.email then
    raise exception 'este convite foi emitido para outro e-mail' using errcode = '42501';
  end if;
  insert into public.household_members(household_id, user_id, role)
  values (inv.household_id, auth.uid(), 'member')
  on conflict (household_id, user_id) do update set status = 'active';
  update public.invitations set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.household_id;
end $$;

create function public.remove_member(p_household uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_household) then raise exception 'apenas o titular pode remover membros' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'o titular não pode se remover' using errcode = '42501'; end if;
  update public.household_members set status = 'removed' where household_id = p_household and user_id = p_user;
  -- revoga tudo que o membro removido compartilhou ou recebia
  update public.sharing_grants set revoked_at = now()
   where household_id = p_household and revoked_at is null and (grantor_id = p_user or grantee_id = p_user);
end $$;

-- ───────────── RLS ─────────────
alter table public.households        enable row level security;
alter table public.profiles          enable row level security;
alter table public.household_members enable row level security;
alter table public.invitations       enable row level security;
alter table public.sharing_grants    enable row level security;
alter table public.audit_log         enable row level security;
alter table public.households        force row level security;
alter table public.profiles          force row level security;
alter table public.household_members force row level security;
alter table public.invitations       force row level security;
alter table public.sharing_grants    force row level security;
alter table public.audit_log         force row level security;

create policy households_select on public.households for select to authenticated
  using (deleted_at is null and public.is_member(id));
create policy households_update on public.households for update to authenticated
  using (public.is_owner(id)) with check (public.is_owner(id));

-- perfil próprio e de quem divide um núcleo comigo
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = auth.uid() or exists (
    select 1 from public.household_members a join public.household_members b on a.household_id = b.household_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = profiles.user_id and b.status = 'active'));
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy members_select on public.household_members for select to authenticated
  using (public.is_member(household_id));

create policy invitations_select on public.invitations for select to authenticated
  using (public.is_owner(household_id));

create policy grants_select on public.sharing_grants for select to authenticated
  using (public.is_member(household_id) and (grantor_id = auth.uid() or grantee_id = auth.uid()));
create policy grants_insert on public.sharing_grants for insert to authenticated
  with check (grantor_id = auth.uid() and public.is_member(household_id));
create policy grants_update on public.sharing_grants for update to authenticated
  using (grantor_id = auth.uid()) with check (grantor_id = auth.uid());

create policy audit_select on public.audit_log for select to authenticated
  using (household_id is not null and public.is_member(household_id) and (actor_id = auth.uid() or public.is_owner(household_id)));

-- ───────────── Privilégios (princípio do menor privilégio) ─────────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.households, public.household_members, public.sharing_grants, public.audit_log to authenticated;
grant update (name) on public.households to authenticated;
grant select, update (display_name) on public.profiles to authenticated;   -- telefone só via servidor (v1.0)
grant select (id, household_id, email, expires_at, accepted_at, revoked_at, created_at) on public.invitations to authenticated; -- sem token_hash
grant insert, update (level, revoked_at) on public.sharing_grants to authenticated;

grant execute on function public.is_member(uuid), public.is_owner(uuid) to authenticated;
grant execute on function public.create_household(text), public.create_invitation(uuid, text),
  public.revoke_invitation(uuid), public.accept_invitation(text), public.remove_member(uuid, uuid) to authenticated;
