-- Acesso da agência ao painel das lojas ("Abrir painel da loja" no Painel Empresarial).
--
-- Igual ao "Abrir Chatwoot": a agência entra com um usuário próprio, "Wissen
-- (agência)", nunca com o login Google do dono. O Painel Empresarial cria esse
-- usuário uma vez (auth admin API), libera a loja para ele nesta tabela e gera
-- um link de login de uso único que cai direto no painel daquela loja.
--
-- O que muda:
--   * store_agency_access: quais lojas o usuário da agência pode abrir;
--   * owns_tenant(): vale também para a agência, mesmo com a loja bloqueada
--     (é a agência quem bloqueia, e às vezes precisa mexer na loja assim);
--   * stores / store_access_blocks: a agência lê (e edita) a loja liberada;
--   * a trava de e-mail (0039) deixa passar o e-mail do usuário da agência,
--     que só o Painel Empresarial grava em admin_settings;
--   * bootstrap_store() não cria loja nova para o usuário da agência.

create table if not exists public.store_agency_access (
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  granted_by     text not null default 'painel',
  granted_at     timestamptz not null default now(),
  last_opened_at timestamptz,
  primary key (tenant_id, user_id)
);

comment on table public.store_agency_access is
  'Lojas que o usuário da agência (Wissen) pode abrir no painel das lojas. Gravado só pelo Painel Empresarial.';

alter table public.store_agency_access enable row level security;
revoke all on public.store_agency_access from anon, authenticated;
grant select on public.store_agency_access to authenticated;

drop policy if exists agency_read_own on public.store_agency_access;
create policy agency_read_own on public.store_agency_access
  for select to authenticated
  using (user_id = auth.uid());

create or replace function public.is_agency_for(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.store_agency_access a
    where a.tenant_id = p_tenant and a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_agency_for(uuid) from public, anon;
grant execute on function public.is_agency_for(uuid) to authenticated;

-- Dono: precisa da loja e de ela não estar bloqueada. Agência: precisa da liberação.
create or replace function public.owns_tenant(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    exists (
      select 1 from public.stores s
      where s.tenant_id = p_tenant and s.owner_id = auth.uid()
    )
    and not exists (
      select 1 from public.store_access_blocks b where b.tenant_id = p_tenant
    )
  )
  or public.is_agency_for(p_tenant);
$$;

drop policy if exists agency_read_store on public.stores;
create policy agency_read_store on public.stores
  for select to authenticated
  using (public.is_agency_for(tenant_id));

drop policy if exists agency_update_store on public.stores;
create policy agency_update_store on public.stores
  for update to authenticated
  using (public.is_agency_for(tenant_id))
  with check (public.is_agency_for(tenant_id));

drop policy if exists agency_read_block on public.store_access_blocks;
create policy agency_read_block on public.store_access_blocks
  for select to authenticated
  using (public.is_agency_for(tenant_id));

-- Ninguém troca o dono da loja pelo painel (nem a agência, nem o próprio dono).
-- Funções do banco (security definer) e o Painel Empresarial (service role) seguem livres.
create or replace function public.stores_keep_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id and current_user in ('authenticated', 'anon') then
    raise exception 'O dono da loja não pode ser trocado pelo painel.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists wissen_stores_keep_owner on public.stores;
create trigger wissen_stores_keep_owner
  before update of owner_id on public.stores
  for each row execute function public.stores_keep_owner();

-- E-mail do dono, para a tela de relatórios e o cadastro da equipe mostrarem o
-- dono de verdade quando quem está logado é a agência.
create or replace function public.store_owner_email(p_tenant uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(u.email)
  from public.stores s
  join auth.users u on u.id = s.owner_id
  where s.tenant_id = p_tenant and public.owns_tenant(p_tenant)
  order by s.created_at
  limit 1;
$$;

revoke all on function public.store_owner_email(uuid) from public, anon;
grant execute on function public.store_owner_email(uuid) to authenticated;

-- Trava de e-mail (0039): o usuário da agência não está na lista de clientes.
create or replace function public.enforce_access_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enforce boolean;
begin
  select (value #>> '{}')::boolean into v_enforce
  from public.admin_settings where key = 'enforce_allowlist';

  -- Sem a linha de configuração a trava continua ligada (falha fechada).
  if v_enforce is false then
    return new;
  end if;

  -- Usuário da agência: o Painel Empresarial grava o e-mail antes de criar a conta.
  if new.email is not null and exists (
    select 1 from public.admin_settings
    where key = 'painel_lojas_agencia'
      and lower(btrim(value ->> 'email')) = lower(btrim(new.email))
  ) then
    return new;
  end if;

  if new.email is null or not exists (
    select 1 from public.access_allowlist a
    where a.email = lower(btrim(new.email)) and a.revoked_at is null
  ) then
    raise exception 'WISSEN_ACCESS_NOT_APPROVED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- O usuário da agência não tem loja própria: nada de criar uma loja vazia para ele.
create or replace function public.bootstrap_store(p_nome text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid    uuid := auth.uid();
  v_store  public.stores%rowtype;
  v_tenant uuid;
  v_nome   text := coalesce(nullif(btrim(p_nome), ''), 'Minha Loja');
  v_slug   text;
begin
  if v_uid is null then
    raise exception 'E preciso estar autenticado.';
  end if;

  select * into v_store from public.stores where owner_id = v_uid order by created_at limit 1;

  if v_store.id is not null and v_store.tenant_id is not null then
    return v_store.id;
  end if;

  if v_store.id is null and exists (select 1 from public.store_agency_access a where a.user_id = v_uid) then
    raise exception 'WISSEN_AGENCIA_SEM_LOJA_PROPRIA' using errcode = 'P0001';
  end if;

  v_slug := coalesce(nullif(public.slugify_pt(v_nome), ''), 'loja') || '-' || substr(gen_random_uuid()::text, 1, 6);

  insert into public.tenants (nome, slug) values (v_nome, v_slug) returning id into v_tenant;
  insert into public.tenant_settings (tenant_id) values (v_tenant) on conflict do nothing;

  if v_store.id is null then
    insert into public.stores (owner_id, name, tenant_id, slug)
    values (v_uid, v_nome, v_tenant, v_slug)
    returning * into v_store;
  else
    update public.stores set tenant_id = v_tenant where id = v_store.id;
  end if;

  insert into public.tenant_agents (tenant_id, agent_type, system_prompt)
  select v_tenant, x.t, coalesce(public.render_agent_prompt(v_tenant, x.t), x.fb)
  from (values
    ('descoberta',   'Entenda o cliente antes de oferecer: veiculo de interesse, uso, troca, forma de pagamento e valor de entrada. Uma pergunta por vez.'),
    ('encantamento', 'Apresente o veiculo usando somente a ficha tecnica real do estoque e envie as fotos cadastradas, na ordem em que estao.'),
    ('fechamento',   'Conduza para a visita ou test-drive: ofereca dois horarios concretos e agende na agenda da loja assim que o cliente escolher.'),
    ('negociacao',   'Conduza a negociacao de pagamento sem dar valor de parcela nem taxa: entenda a parcela que cabe, a entrada e a troca, explique como funciona o financiamento e passe ao consultor com a coleta pronta.'),
    ('captacao',     'Atenda quem quer vender ou consignar o carro: tire as duvidas com as regras da loja, registre o carro oferecido com as fotos e passe ao consultor. Nunca de valor.')
  ) as x(t, fb);

  return v_store.id;
end;
$function$;
