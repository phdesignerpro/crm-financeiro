\set ON_ERROR_STOP on
-- Cenário: Alex e Bia (núcleo 1), Carla (núcleo 2, outra família), Dani (sem núcleo, e-mail diferente).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','alex@ex.com','{"display_name":"Alex"}'),
 ('00000000-0000-0000-0000-00000000000b','bia@ex.com','{"display_name":"Bia"}'),
 ('00000000-0000-0000-0000-00000000000c','carla@ex.com','{}'),
 ('00000000-0000-0000-0000-00000000000d','dani@ex.com','{}');

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'FALHOU (deveria ser negado): %', label;
end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'

-- 1. Perfis criados automaticamente
select pg_temp.eq((select display_name from public.profiles where user_id=:'A'), 'Alex', 'perfil criado com display_name');
select pg_temp.eq((select display_name from public.profiles where user_id=:'C'), 'carla', 'perfil usa parte do e-mail por padrão');

-- 2. Alex cria o núcleo e convida Bia; Carla cria outro núcleo
select pg_temp.as_user(:'A');
select public.create_household('Casa do Alex') as h1 \gset
select pg_temp.eq((select count(*) from public.households)::int, 1, 'Alex vê 1 núcleo');
select public.create_invitation(:'h1', 'BIA@ex.com') as tok \gset
select pg_temp.eq((select count(*) from public.invitations)::int, 1, 'titular vê o convite');
select pg_temp.expect_fail('select token_hash from public.invitations', 'token_hash não pode ser lido');

select pg_temp.as_user(:'C');
select public.create_household('Casa da Carla') as h2 \gset
select pg_temp.eq((select count(*) from public.households)::int, 1, 'Carla vê só o próprio núcleo');

-- 3. Convite: e-mail errado não aceita; Bia aceita; token não reutilizável
select pg_temp.as_user(:'D');
select pg_temp.expect_fail(format('select public.accept_invitation(%L)', :'tok'), 'e-mail diferente não aceita convite');
select pg_temp.expect_fail('select public.accept_invitation(''token-inexistente'')', 'token inexistente');
select pg_temp.as_user(:'B');
select public.accept_invitation(:'tok');
select pg_temp.eq((select count(*) from public.household_members where household_id=:'h1')::int, 2, 'Bia entrou e vê 2 membros');
select pg_temp.expect_fail(format('select public.accept_invitation(%L)', :'tok'), 'convite não é reutilizável');
select pg_temp.eq((select count(*) from public.profiles)::int, 2, 'Bia vê perfis de Alex e dela (não o de Carla/Dani)');

-- 4. Isolamento entre famílias
select pg_temp.as_user(:'C');
select pg_temp.eq((select count(*) from public.household_members where household_id=:'h1')::int, 0, 'Carla não vê membros da outra família');
select pg_temp.eq((select count(*) from public.invitations where household_id=:'h1')::int, 0, 'Carla não vê convites da outra família');
select pg_temp.eq((select count(*) from public.audit_log where household_id=:'h1')::int, 0, 'Carla não vê auditoria da outra família');
select pg_temp.expect_fail(format('select public.create_invitation(%L, ''x@ex.com'')', :'h1'), 'Carla não convida para o núcleo alheio');
update public.households set name='hack' where id=:'h1';   -- RLS filtra: 0 linhas afetadas
select pg_temp.as_user(:'A'); -- confirma que nada mudou
select pg_temp.eq((select name from public.households where id=:'h1'), 'Casa do Alex', 'nome do núcleo intacto');

-- 5. Papéis: membro comum não convida, não renomeia e não remove
select pg_temp.as_user(:'B');
select pg_temp.expect_fail(format('select public.create_invitation(%L, ''z@ex.com'')', :'h1'), 'membro não convida');
select pg_temp.expect_fail(format('select public.remove_member(%L, %L)', :'h1', :'A'), 'membro não remove titular');
update public.households set name='Renomeado por Bia' where id=:'h1';
select pg_temp.as_user(:'A');
select pg_temp.eq((select name from public.households where id=:'h1'), 'Casa do Alex', 'membro comum não renomeia o núcleo');
select pg_temp.eq((select count(*) from public.invitations where household_id=:'h1')::int, 1, 'titular continua vendo o convite aceito');
select pg_temp.as_user(:'B');
select pg_temp.eq((select count(*) from public.invitations)::int, 0, 'membro comum não vê convites');

-- 6. Escrita direta é bloqueada (só via RPC)
select pg_temp.expect_fail(format('insert into public.households(name,created_by) values (''x'',%L)', :'B'), 'insert direto em households');
select pg_temp.expect_fail(format('insert into public.household_members(household_id,user_id,role) values (%L,%L,''owner'')', :'h2', :'B'), 'auto-inclusão em outro núcleo');
select pg_temp.expect_fail(format('update public.household_members set role=''owner'' where household_id=%L and user_id=%L', :'h1', :'B'), 'auto-promoção a titular');
select pg_temp.expect_fail('update public.profiles set phone_verified_at = now()', 'usuário não marca telefone como verificado');
select pg_temp.expect_fail(format('update public.profiles set phone_e164=''+5511999999999'' where user_id=%L', :'B'), 'telefone só pelo servidor');
update public.profiles set display_name='Bia Souza' where user_id=:'B';
select pg_temp.eq((select display_name from public.profiles where user_id=:'B'), 'Bia Souza', 'usuário edita o próprio nome');
update public.profiles set display_name='invadido' where user_id=:'A';
select pg_temp.as_user(:'A');
select pg_temp.eq((select display_name from public.profiles where user_id=:'A'), 'Alex', 'não edita perfil alheio');

-- 7. Permissões de compartilhamento
select pg_temp.as_user(:'B');
insert into public.sharing_grants(household_id,grantor_id,grantee_id,scope,level) values (:'h1',:'B',:'A','transactions','totals');
select pg_temp.expect_fail(format('insert into public.sharing_grants(household_id,grantor_id,grantee_id,scope,level) values (%L,%L,%L,''balances'',''detail'')', :'h1', :'A', :'B'), 'não concede em nome de outro');
select pg_temp.expect_fail(format('insert into public.sharing_grants(household_id,grantor_id,grantee_id,scope,level) values (%L,%L,%L,''goals'',''detail'')', :'h1', :'B', :'C'), 'grantee precisa ser membro do mesmo núcleo');
select pg_temp.as_user(:'A');
select pg_temp.eq((select level from public.sharing_grants where grantee_id=:'A'), 'totals', 'Alex enxerga o que Bia concedeu a ele');
update public.sharing_grants set level='detail';   -- RLS filtra: Alex não é o concedente
select pg_temp.eq((select level from public.sharing_grants where grantee_id=:'A'), 'totals', 'permissão intacta');
select pg_temp.as_user(:'B');
update public.sharing_grants set revoked_at = now() where grantee_id=:'A';
select pg_temp.eq((select count(*) from public.sharing_grants where revoked_at is not null)::int, 1, 'concedente revoga');
select pg_temp.as_user(:'C');
select pg_temp.eq((select count(*) from public.sharing_grants)::int, 0, 'terceiros não veem permissões');

-- 8. Auditoria: imutável e com visibilidade correta
select pg_temp.as_user(:'A');
select pg_temp.expect_fail('delete from public.audit_log', 'sem delete em auditoria');
select pg_temp.expect_fail('update public.audit_log set action=''x''', 'sem update em auditoria');
select pg_temp.expect_fail('truncate public.audit_log', 'sem truncate em auditoria');
select pg_temp.eq((select count(*) from public.audit_log where entity='household_members')::int > 0, true, 'titular vê auditoria do núcleo');
select pg_temp.eq((select count(*) from public.audit_log where after ? 'token_hash')::int, 0, 'token_hash nunca vai para a auditoria');
select pg_temp.as_user(:'B');
select pg_temp.eq((select count(*) from public.audit_log where actor_id <> :'B')::int, 0, 'membro comum vê só as próprias ações');
select pg_temp.as_none();
-- superusuário (tests): mesmo assim o trigger impede alteração
select pg_temp.expect_fail('delete from public.audit_log', 'trigger impede delete até para superusuário');

-- 9. Convite expirado e revogado
select pg_temp.as_user(:'A');
select public.create_invitation(:'h1', 'dani@ex.com') as tok2 \gset
select public.create_invitation(:'h1', 'dani@ex.com') as tok3 \gset
select pg_temp.as_none();
update public.invitations set expires_at = now() - interval '1 minute' where token_hash = encode(sha256(convert_to(:'tok2','UTF8')),'hex');
select id as inv3 from public.invitations where token_hash = encode(sha256(convert_to(:'tok3','UTF8')),'hex') \gset
select pg_temp.as_user(:'D');
select pg_temp.expect_fail(format('select public.accept_invitation(%L)', :'tok2'), 'convite expirado');
select pg_temp.as_user(:'A');
select public.revoke_invitation(:'inv3');
select pg_temp.as_user(:'D');
select pg_temp.expect_fail(format('select public.accept_invitation(%L)', :'tok3'), 'convite revogado');

-- 10. Remoção de membro revoga permissões e corta o acesso
select pg_temp.as_user(:'A');
select public.remove_member(:'h1', :'B');
select pg_temp.expect_fail(format('select public.remove_member(%L, %L)', :'h1', :'A'), 'titular não se remove');
select pg_temp.as_user(:'B');
select pg_temp.eq((select count(*) from public.households)::int, 0, 'Bia removida não vê mais o núcleo');
select pg_temp.eq((select count(*) from public.household_members)::int, 0, 'Bia removida não vê membros');

-- 11. Anônimo não acessa nada
select pg_temp.as_none();
set role anon;
select pg_temp.expect_fail('select * from public.households', 'anon sem acesso a households');
select pg_temp.expect_fail('select public.create_household(''x'')', 'anon não cria núcleo');
reset role;

\echo 'RLS: todos os cenários passaram'
