-- Funcao de cada pessoa da equipe: dono, gerente, vendedor, financeiro, RH, outro.
--
-- Ate aqui a equipe so tinha o papel no Chatwoot (administrador ou agente), e a
-- Julia nao sabia quem trabalha na loja. Quando alguem pedia uma pessoa pelo
-- nome ela prometia chamar qualquer nome -- em 15/12 a JC CAR recebeu "queria
-- falar com a Marcia" e a Julia respondeu "Vou avisar a Marcia", sem existir
-- Marcia na loja.
--
-- Agora:
--   * cada pessoa tem uma funcao (etiqueta) escolhida no cadastro da equipe;
--   * tenant_context entrega a equipe inteira (equipe) e o dono (dono_chatwoot_id);
--   * o rodizio de vendas (vendedores) passa a ser so de quem tem funcao vendedor
--     -- quem e do RH ou do financeiro nao recebe lead de venda por sorteio.
--     Loja sem nenhum vendedor marcado continua com a regra antiga.

alter table public.salespeople
  add column if not exists funcao text not null default 'vendedor',
  add column if not exists funcao_detalhe text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'salespeople_funcao_check') then
    alter table public.salespeople
      add constraint salespeople_funcao_check
      check (funcao in ('dono', 'gerente', 'vendedor', 'financeiro', 'rh', 'outro'));
  end if;
end $$;

comment on column public.salespeople.funcao is
  'Funcao na loja: dono, gerente, vendedor, financeiro, rh ou outro. A Julia usa para saber quem trabalha na loja e para quem passar a conversa.';
comment on column public.salespeople.funcao_detalhe is
  'Quando funcao = outro: qual (ex.: despachante, recepcao).';

-- Quem ja estava cadastrado: o administrador da central e o dono; o resto, vendedor.
update public.salespeople set funcao = 'dono' where role = 'administrator' and funcao = 'vendedor';

-- O painel das lojas grava a equipe direto pelo papel authenticated (grants por coluna).
grant select (funcao, funcao_detalhe), insert (funcao, funcao_detalhe), update (funcao, funcao_detalhe)
  on public.salespeople to authenticated;

create or replace function public.tenant_context(p_account_id bigint, p_inbox_id bigint default null)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions'
as $function$
  select jsonb_build_object(
    'found', true,
    -- Fila do rodizio de vendas: quem tem funcao vendedor. Loja sem nenhum
    -- vendedor marcado cai na regra antiga (agentes; sem agente, todo mundo).
    'vendedores', coalesce((
      select jsonb_agg(jsonb_build_object('nome', s.name, 'chatwoot_user_id', s.chatwoot_user_id) order by s.created_at)
      from public.salespeople s
      where s.tenant_id = t.id and s.chatwoot_user_id is not null
        and (
          s.funcao = 'vendedor'
          or (
            not exists (select 1 from public.salespeople s3 where s3.tenant_id = t.id and s3.chatwoot_user_id is not null and s3.funcao = 'vendedor')
            and (coalesce(s.role, 'agent') = 'agent' or not exists (select 1 from public.salespeople s2 where s2.tenant_id = t.id and s2.chatwoot_user_id is not null and coalesce(s2.role, 'agent') = 'agent'))
          )
        )
    ), '[]'::jsonb),
    -- Todo mundo que trabalha na loja, com a funcao. A Julia so confirma e so
    -- chama quem esta nesta lista.
    'equipe', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nome', s.name,
        'funcao', s.funcao,
        'funcao_detalhe', s.funcao_detalhe,
        'chatwoot_user_id', s.chatwoot_user_id
      ) order by case s.funcao when 'dono' then 0 when 'gerente' then 1 when 'vendedor' then 2 else 3 end, s.created_at)
      from public.salespeople s
      where s.tenant_id = t.id
    ), '[]'::jsonb),
    -- Para quem vai a conversa quando pedem alguem que nao e da loja.
    'dono_chatwoot_id', coalesce(
      (select s.chatwoot_user_id from public.salespeople s
        where s.tenant_id = t.id and s.chatwoot_user_id is not null and s.funcao = 'dono'
        order by s.created_at limit 1),
      (select s.chatwoot_user_id from public.salespeople s
        where s.tenant_id = t.id and s.chatwoot_user_id is not null and s.role = 'administrator'
        order by s.created_at limit 1)
    ),
    -- Telefones de quem recebe mensagem automatica da agencia (avisos de vendedor e relatorios),
    -- de TODAS as lojas: os avisos saem do numero da agencia e caem na caixa dessa loja.
    -- A Julia usa para nao confundir aviso automatico com vendedor assumindo a conversa.
    'telefones_equipe', coalesce((
      select jsonb_agg(distinct f)
      from (
        select regexp_replace(sp.telefone, '\D', '', 'g') as f from public.salespeople sp where sp.telefone is not null
        union
        select regexp_replace(n.num, '\D', '', 'g') from public.report_settings rs, jsonb_array_elements_text(to_jsonb(rs.whatsapp_numbers)) as n(num)
      ) x
      where length(f) >= 10
    ), '[]'::jsonb),
    'admin_chatwoot_id', (
      select s.chatwoot_user_id from public.salespeople s
      where s.tenant_id = t.id and s.chatwoot_user_id is not null and s.role = 'administrator'
      order by s.created_at
      limit 1
    ),
    'tenant_id', t.id,
    'slug', t.slug,
    'nome', t.nome,
    'timezone', t.timezone,
    'chatwoot_base_url', s.chatwoot_base_url,
    'chatwoot_token', s.chatwoot_token,
    'evolution_base_url', s.evolution_base_url,
    'evolution_instance', s.evolution_instance,
    'bot_phone', s.bot_phone,
    'google_calendar_id', s.google_calendar_id,
    'team_atendimento_id', s.team_atendimento_id,
    'team_descoberta_id', s.team_descoberta_id,
    'team_fechamento_id', s.team_fechamento_id,
    'team_encantamento_id', s.team_encantamento_id,
    'horario_atendimento', s.horario_atendimento,
    'ai_hours', s.ai_hours,
    'endereco_loja', s.endereco_loja,
    'followup_ativo', s.followup_ativo,
    'prompts', coalesce((
      select jsonb_object_agg(a.agent_type, a.system_prompt)
      from public.tenant_agents a
      where a.tenant_id = t.id and a.ativo
    ), '{}'::jsonb),
    'models', coalesce((
      select jsonb_object_agg(a.agent_type, jsonb_build_object('model', a.model, 'temperature', a.temperature))
      from public.tenant_agents a
      where a.tenant_id = t.id and a.ativo
    ), '{}'::jsonb)
  )
  from public.tenant_channels c
  join public.tenants t on t.id = c.tenant_id and t.ativo
  left join public.tenant_settings s on s.tenant_id = t.id
  where c.ativo
    and c.chatwoot_account_id = p_account_id
    and (c.chatwoot_inbox_id is null or p_inbox_id is null or c.chatwoot_inbox_id = p_inbox_id)
  order by c.chatwoot_inbox_id nulls last
  limit 1;
$function$;
