-- 0069: Calendário Wissen -- feriados, férias e dias em que a loja não abre.
--
-- O horário semanal (stores.business_hours) continua sendo a regra de todo dia.
-- O calendário só FECHA dias inteiros: nunca abre um dia que o horário semanal
-- fecha (a loja que não abre sábado continua sem abrir sábado).
--
-- Quem responde "a loja está aberta agora? por quê não? quando volta?" é UMA
-- função só, situacao_da_loja. Ela é lida:
--   * pela Júlia, no tenant_context (campo calendario);
--   * pelos fluxos do n8n que decidem se chamam vendedor (rodízio, rede de
--     segurança, aviso ao vendedor, transferência), pela coluna calculada
--     situacao_calendario de stores;
--   * pelo painel da loja, que desenha o calendário com calendario_da_loja.
-- Assim o que o lojista vê no calendário é exatamente o que a Júlia usa.
--
-- Feriados nacionais já vêm FECHADOS; a loja marca "vamos abrir" se abrir.
-- Pontos facultativos (Carnaval, Corpus Christi, vésperas de Natal e de Ano
-- Novo) aparecem no calendário, mas ficam ABERTOS: a loja fecha se quiser.
-- Feriado da cidade ou do estado a loja marca (cada cidade tem os seus).

-- ---------------------------------------------------------------------------
-- 1) O que a loja marcou
-- ---------------------------------------------------------------------------
create table if not exists public.loja_calendario (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  -- ferias | feriado (um feriado da cidade, ou um nacional confirmado) |
  -- feriado_estendido | fechado | aberto (abre num feriado que viria fechado)
  tipo          text not null,
  data_inicio   date not null,
  data_fim      date not null,
  nome          text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint loja_calendario_tipo check (tipo in ('ferias', 'feriado', 'feriado_estendido', 'fechado', 'aberto')),
  -- 60 dias no máximo por período: a reserva do vendedor no n8n vale 62 dias.
  constraint loja_calendario_periodo check (data_fim >= data_inicio and data_fim - data_inicio <= 59),
  constraint loja_calendario_aberto_um_dia check (tipo <> 'aberto' or data_fim = data_inicio),
  constraint loja_calendario_nome check (nome is null or char_length(btrim(nome)) between 1 and 60)
);

create index if not exists loja_calendario_tenant_periodo_idx
  on public.loja_calendario (tenant_id, data_inicio, data_fim);

create or replace function public.loja_calendario_atualizado()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists loja_calendario_atualizado on public.loja_calendario;
create trigger loja_calendario_atualizado
  before update on public.loja_calendario
  for each row execute function public.loja_calendario_atualizado();

revoke execute on function public.loja_calendario_atualizado() from public, anon, authenticated;

alter table public.loja_calendario enable row level security;
revoke all on public.loja_calendario from anon, authenticated;
grant select, insert, update, delete on public.loja_calendario to authenticated;
grant all on public.loja_calendario to service_role;

drop policy if exists loja_calendario_dono on public.loja_calendario;
create policy loja_calendario_dono on public.loja_calendario
  for all to authenticated
  using (public.owns_tenant(tenant_id))
  with check (public.owns_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 2) Feriados nacionais (Páscoa pelo algoritmo de Meeus/Butcher)
-- ---------------------------------------------------------------------------
create or replace function public.feriados_do_ano(p_ano int)
returns table (data date, codigo text, nome text, tipo text, fecha_por_padrao boolean)
language sql
immutable
set search_path to 'public'
as $$
  with p as (select p_ano as y where p_ano between 2000 and 2200),
  e1 as (select y, y % 19 as a, y / 100 as b, y % 100 as c from p),
  e2 as (select y, a, b, c, b / 4 as d, b % 4 as e, (b + 8) / 25 as f from e1),
  e3 as (select y, a, b, c, d, e, (b - f + 1) / 3 as g from e2),
  e4 as (select y, a, c, e, (19 * a + b - d - g + 15) % 30 as h from e3),
  e5 as (select y, a, h, (32 + 2 * e + 2 * (c / 4) - h - (c % 4)) % 7 as l from e4),
  e6 as (select y, h, l, (a + 11 * h + 22 * l) / 451 as m from e5),
  pa as (select y, make_date(y, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1) as pascoa from e6)
  select x.dia, x.cod, x.nom, x.tip, x.fecha
  from pa,
  lateral (values
    (make_date(pa.y, 1, 1),   'ano_novo',          'Ano Novo',                 'feriado',      true),
    (pa.pascoa - 48,          'carnaval',          'Carnaval',                 'facultativo',  false),
    (pa.pascoa - 47,          'carnaval',          'Carnaval',                 'facultativo',  false),
    (pa.pascoa - 2,           'sexta_santa',       'Sexta-feira Santa',        'feriado',      true),
    (pa.pascoa,               'pascoa',            'Páscoa',                   'comemorativa', false),
    (make_date(pa.y, 4, 21),  'tiradentes',        'Tiradentes',               'feriado',      true),
    (make_date(pa.y, 5, 1),   'trabalho',          'Dia do Trabalho',          'feriado',      true),
    (pa.pascoa + 60,          'corpus_christi',    'Corpus Christi',           'facultativo',  false),
    (make_date(pa.y, 9, 7),   'independencia',     'Independência do Brasil',  'feriado',      true),
    (make_date(pa.y, 10, 12), 'aparecida',         'Nossa Senhora Aparecida',  'feriado',      true),
    (make_date(pa.y, 11, 2),  'finados',           'Finados',                  'feriado',      true),
    (make_date(pa.y, 11, 15), 'republica',         'Proclamação da República', 'feriado',      true),
    (make_date(pa.y, 11, 20), 'consciencia_negra', 'Dia da Consciência Negra', 'feriado',      true),
    (make_date(pa.y, 12, 24), 'vespera_natal',     'Véspera de Natal',         'facultativo',  false),
    (make_date(pa.y, 12, 25), 'natal',             'Natal',                    'feriado',      true),
    (make_date(pa.y, 12, 31), 'vespera_ano_novo',  'Véspera de Ano Novo',      'facultativo',  false)
  ) as x(dia, cod, nom, tip, fecha)
  -- Consciência Negra é feriado nacional desde 2024 (Lei 14.759/2023).
  where x.cod <> 'consciencia_negra' or pa.y >= 2024
  order by x.dia
$$;

-- ---------------------------------------------------------------------------
-- 3) Cada dia do calendário: horário semanal + feriado + o que a loja marcou
-- ---------------------------------------------------------------------------
create or replace function public.calendario_da_loja(p_tenant uuid, p_de date, p_ate date)
returns table (
  data date,
  dia_semana int,           -- 0 = segunda ... 6 = domingo (o mesmo do painel)
  semanal_aberto boolean,   -- o horário semanal abre neste dia
  abre text,
  fecha text,
  feriado_codigo text,
  feriado_nome text,
  feriado_tipo text,        -- feriado | facultativo | comemorativa
  feriado_fecha boolean,    -- feriado nacional que vem fechado
  regra_id uuid,            -- o período marcado pela loja que fecha este dia
  regra_tipo text,
  regra_nome text,
  regra_inicio date,
  regra_fim date,
  aberto_no_feriado boolean,-- a loja marcou que abre neste feriado
  atende boolean,           -- RESULTADO: a loja abre neste dia
  motivo text,              -- null (abre) | semanal | feriado | ferias | feriado_estendido | fechado
  motivo_nome text          -- Natal, Tiradentes, o nome que a loja deu... (null quando não há)
)
language sql
stable
set search_path to 'public'
as $$
  with loja as (
    select case when jsonb_typeof(s.business_hours) = 'array' then s.business_hours else '[]'::jsonb end as semana
    from public.stores s
    where s.tenant_id = p_tenant
    order by s.created_at
    limit 1
  ),
  dias as (
    select g::date as dia, (extract(isodow from g)::int - 1) as dow
    from generate_series(p_de, least(p_ate, p_de + 400), interval '1 day') as g
    where p_de is not null and p_ate is not null and p_ate >= p_de
  ),
  feriados as (
    select distinct on (f.data) f.data, f.codigo, f.nome, f.tipo, f.fecha_por_padrao
    from generate_series(extract(year from p_de)::int, extract(year from least(p_ate, p_de + 400))::int) as ano,
         lateral public.feriados_do_ano(ano) as f
    order by f.data, f.fecha_por_padrao desc, (f.tipo = 'feriado') desc
  )
  select
    d.dia,
    d.dow,
    sem.aberto,
    sem.abre,
    sem.fecha,
    fer.codigo,
    fer.nome,
    fer.tipo,
    coalesce(fer.fecha_por_padrao, false),
    reg.id,
    reg.tipo,
    reg.nome_efetivo,
    reg.data_inicio,
    reg.data_fim,
    (abr.id is not null),
    (sem.aberto and not fechado.cal),
    case
      when reg.id is not null then reg.tipo
      when fechado.cal then 'feriado'
      when not sem.aberto then 'semanal'
    end,
    case
      when reg.id is not null then reg.nome_efetivo
      when fechado.cal then fer.nome
    end
  from dias d
  -- Sem horário semanal cadastrado, o dia conta como aberto (é o que o n8n
  -- sempre fez: "sem dado confiável, trata como aberta").
  left join lateral (
    select
      case when not exists (select 1 from loja l where jsonb_array_length(l.semana) > 0) then true
           else coalesce((select (e->>'aberto') = 'true'
                          from loja l, jsonb_array_elements(l.semana) e
                          where (e->>'dia') ~ '^\d+$' and (e->>'dia')::int = d.dow
                          limit 1), false)
      end as aberto,
      (select nullif(btrim(e->>'abre'), '') from loja l, jsonb_array_elements(l.semana) e
        where (e->>'dia') ~ '^\d+$' and (e->>'dia')::int = d.dow limit 1) as abre,
      (select nullif(btrim(e->>'fecha'), '') from loja l, jsonb_array_elements(l.semana) e
        where (e->>'dia') ~ '^\d+$' and (e->>'dia')::int = d.dow limit 1) as fecha
  ) sem on true
  left join feriados fer on fer.data = d.dia
  left join lateral (
    select r.id, r.tipo, r.data_inicio, r.data_fim,
      coalesce(
        nullif(btrim(r.nome), ''),
        case
          when r.tipo = 'ferias' then null
          -- feriado sem nome: o feriado que cai dentro do período (o prolongado
          -- de quinta a domingo leva o nome do feriado da quinta)
          else (
            select f2.nome
            from (
              select * from public.feriados_do_ano(extract(year from r.data_inicio)::int)
              union all
              select * from public.feriados_do_ano(extract(year from r.data_fim)::int)
              where extract(year from r.data_fim) <> extract(year from r.data_inicio)
            ) f2
            where f2.data between r.data_inicio and r.data_fim and f2.tipo <> 'comemorativa'
            order by (f2.data = d.dia) desc, f2.fecha_por_padrao desc, f2.data
            limit 1
          )
        end
      ) as nome_efetivo
    from public.loja_calendario r
    where r.tenant_id = p_tenant
      and r.tipo <> 'aberto'
      and d.dia between r.data_inicio and r.data_fim
    order by case r.tipo when 'ferias' then 1 when 'feriado_estendido' then 2 when 'feriado' then 3 else 4 end,
             r.criado_em desc
    limit 1
  ) reg on true
  left join lateral (
    select r.id
    from public.loja_calendario r
    where r.tenant_id = p_tenant and r.tipo = 'aberto' and d.dia between r.data_inicio and r.data_fim
    limit 1
  ) abr on true
  cross join lateral (
    select (reg.id is not null or (coalesce(fer.fecha_por_padrao, false) and abr.id is null)) as cal
  ) fechado
  order by d.dia
$$;

-- ---------------------------------------------------------------------------
-- 4) Textos (português do Brasil): dia, hora e motivo
-- ---------------------------------------------------------------------------
create or replace function public.calendario_fmt_hora(p text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when p is null or p !~ '^\d{1,2}:\d{2}' then null
    when split_part(p, ':', 2) = '00' then (split_part(p, ':', 1)::int)::text || 'h'
    else (split_part(p, ':', 1)::int)::text || 'h' || split_part(p, ':', 2)
  end
$$;

-- 'hoje' | 'amanhã, sábado (26/12)' | 'segunda-feira (28/12)'; com preposição:
-- 'na segunda-feira (28/12)' | 'no sábado (02/01)'.
create or replace function public.calendario_fmt_dia(p_dia date, p_hoje date, p_preposicao boolean default false)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when p_dia is null then null
    when p_dia = p_hoje then 'hoje'
    when p_dia = p_hoje + 1 then 'amanhã, ' || s.nome || ' (' || s.ddmm || ')'
    when p_preposicao then (case when s.fds then 'no ' else 'na ' end) || s.nome || ' (' || s.ddmm || ')'
    else s.nome || ' (' || s.ddmm || ')'
  end
  from (
    select
      (array['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'])[extract(isodow from p_dia)::int] as nome,
      extract(isodow from p_dia)::int >= 6 as fds,
      lpad(extract(day from p_dia)::int::text, 2, '0') || '/' || lpad(extract(month from p_dia)::int::text, 2, '0') as ddmm
  ) s
$$;

-- Para o prompt (sem acento, como o resto do prompt).
create or replace function public.calendario_motivo_texto(p_motivo text, p_nome text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case p_motivo
    when 'ferias' then 'porque a loja esta de ferias'
    when 'fechado' then 'porque a loja nao abre neste dia' || coalesce(' (' || nullif(btrim(p_nome), '') || ')', '')
    when 'feriado_estendido' then 'por causa do feriado prolongado' || coalesce(' (' || nullif(btrim(p_nome), '') || ')', '')
    when 'feriado' then case
      when p_nome in ('Natal', 'Ano Novo', 'Carnaval') then 'por causa do ' || p_nome
      when nullif(btrim(p_nome), '') is null then 'por causa do feriado'
      else 'por causa do feriado (' || btrim(p_nome) || ')'
    end
  end
$$;

-- ---------------------------------------------------------------------------
-- 5) A situação da loja num instante: aberta? por quê não? quando volta?
--    Nunca lança erro: qualquer surpresa vira {"erro": ...} e quem lê cai no
--    horário semanal de sempre.
-- ---------------------------------------------------------------------------
create or replace function public.situacao_da_loja(p_tenant uuid, p_agora timestamptz default now())
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_tz text;
  v_local timestamp;
  v_hoje date;
  v_hora text;
  v_sem_aberto boolean;
  v_abre text;
  v_fecha text;
  v_motivo text;
  v_motivo_nome text;
  v_volta date;
  v_volta_abre text;
  v_volta_semanal date;
  v_aberta_semanal boolean;
  v_fechada_cal boolean;
  v_aberta boolean;
  v_mudou boolean;
  v_volta_txt text;
  v_volta_prep text;
  v_motivo_txt text;
  v_caminho text;
  v_festa boolean;
  v_exemplo text;
  v_regra text;
  v_dias text;
  v_frase_volta text;
  v_frase_cliente text;
  v_fechamentos jsonb := '[]'::jsonb;
  v_itens text[] := '{}';
  b record;
begin
  select coalesce(nullif(btrim(s.timezone), ''), nullif(btrim(t.timezone), ''), 'America/Sao_Paulo')
    into v_tz
  from public.stores s
  join public.tenants t on t.id = s.tenant_id
  where s.tenant_id = p_tenant
  order by s.created_at
  limit 1;
  if not found then
    return jsonb_build_object('versao', 1, 'sem_loja', true);
  end if;

  v_local := coalesce(p_agora, now()) at time zone v_tz;
  v_hoje := v_local::date;
  v_hora := to_char(v_local, 'HH24:MI');

  -- Hoje, a próxima abertura de verdade (com o calendário) e a que o horário
  -- semanal sozinho daria -- se forem diferentes, o calendário empurrou a volta.
  with dias as materialized (
    select * from public.calendario_da_loja(p_tenant, v_hoje, v_hoje + 120)
  )
  select h.semanal_aberto, h.abre, h.fecha, h.motivo, h.motivo_nome,
         (select x.data from dias x
           where x.atende and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1),
         (select x.abre from dias x
           where x.atende and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1),
         (select x.data from dias x
           where x.semanal_aberto and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1)
    into v_sem_aberto, v_abre, v_fecha, v_motivo, v_motivo_nome, v_volta, v_volta_abre, v_volta_semanal
  from dias h
  where h.data = v_hoje;

  -- A mesma conta que os nós do n8n sempre fizeram (texto HH:MM comparado).
  v_aberta_semanal := coalesce(v_sem_aberto, true)
    and (v_hora collate "C") >= coalesce(v_abre, '00:00')
    and (v_hora collate "C") < coalesce(v_fecha, '23:59');
  v_fechada_cal := v_motivo is not null and v_motivo <> 'semanal';
  v_aberta := v_aberta_semanal and not v_fechada_cal;
  v_mudou := not v_aberta and v_volta is distinct from v_volta_semanal;

  v_volta_txt := public.calendario_fmt_dia(v_volta, v_hoje)
    || coalesce(', às ' || public.calendario_fmt_hora(v_volta_abre), '');
  v_volta_prep := public.calendario_fmt_dia(v_volta, v_hoje, true)
    || coalesce(', às ' || public.calendario_fmt_hora(v_volta_abre), '');

  -- Fechamentos do calendário nos próximos 30 dias, em blocos de dias seguidos.
  for b in
    with dias as materialized (
      select * from public.calendario_da_loja(p_tenant, v_hoje, v_hoje + 120)
    ),
    fech as (
      select x.data, x.motivo, x.motivo_nome,
             coalesce(x.regra_id::text, 'feriado:' || coalesce(x.feriado_codigo, x.data::text)) as chave
      from dias x
      where x.motivo is not null and x.motivo <> 'semanal' and x.data <= v_hoje + 30
    ),
    ilhas as (
      select f.*, f.data - (row_number() over (partition by f.chave order by f.data))::int as grupo
      from fech f
    ),
    blocos as (
      select min(i.data) as inicio, max(i.data) as fim, min(i.motivo) as motivo, min(i.motivo_nome) as nome
      from ilhas i
      group by i.chave, i.grupo
    )
    select bl.*,
      (select x.data from dias x where x.atende and x.data > bl.fim order by x.data limit 1) as volta,
      (select x.abre from dias x where x.atende and x.data > bl.fim order by x.data limit 1) as volta_abre
    from blocos bl
    order by bl.inicio
  loop
    v_fechamentos := v_fechamentos || jsonb_build_object(
      'inicio', b.inicio, 'fim', b.fim, 'motivo', b.motivo, 'nome', b.nome,
      'volta_em', case when b.volta is null then null else b.volta::text || coalesce('T' || b.volta_abre, '') end,
      'volta_texto', public.calendario_fmt_dia(b.volta, v_hoje) || coalesce(', às ' || public.calendario_fmt_hora(b.volta_abre), '')
    );
    if b.inicio > v_hoje then
      v_itens := v_itens || (
        case when b.fim = b.inicio
          then public.calendario_fmt_dia(b.inicio, v_hoje)
          else 'de ' || public.calendario_fmt_dia(b.inicio, v_hoje) || ' a ' || public.calendario_fmt_dia(b.fim, v_hoje)
        end
        || ': ' || coalesce(b.nome, case b.motivo when 'ferias' then 'ferias da loja' when 'feriado_estendido' then 'feriado prolongado' when 'feriado' then 'feriado' else 'loja fechada' end)
        || coalesce(' -- volta ' || public.calendario_fmt_dia(b.volta, v_hoje) || coalesce(', às ' || public.calendario_fmt_hora(b.volta_abre), ''), '')
      );
    end if;
    -- O que está no caminho até a volta (para a noite antes de um feriado).
    if v_caminho is null and not v_aberta and not v_fechada_cal and b.inicio > v_hoje
       and (v_volta is null or b.inicio < v_volta) then
      v_caminho := case when b.fim = b.inicio
          then public.calendario_fmt_dia(b.inicio, v_hoje)
          else 'de ' || public.calendario_fmt_dia(b.inicio, v_hoje) || ' a ' || public.calendario_fmt_dia(b.fim, v_hoje)
        end
        || ' a loja nao abre (' || coalesce(b.nome, case b.motivo when 'ferias' then 'ferias' when 'feriado_estendido' then 'feriado prolongado' when 'feriado' then 'feriado' else 'loja fechada' end) || ')';
    end if;
  end loop;

  if array_length(v_itens, 1) > 0 then
    v_dias := 'DIAS SEM ATENDIMENTO NOS PROXIMOS DIAS (calendario da loja -- nunca marque visita nesses dias; se o cliente quiser vir num deles, diga o motivo numa frase e ofereca o primeiro dia aberto depois): '
      || array_to_string(v_itens, '; ') || '.';
  end if;

  if v_fechada_cal then
    v_motivo_txt := public.calendario_motivo_texto(v_motivo, v_motivo_nome);
    v_festa := v_motivo = 'feriado' and v_motivo_nome in ('Natal', 'Ano Novo');
    v_exemplo := case v_motivo
      when 'ferias' then 'A loja esta de ferias e volta ' || coalesce(v_volta_prep, 'logo') || ' -- assim que a gente voltar, um consultor te chama.'
      when 'feriado_estendido' then 'A loja esta fechada por causa do feriado prolongado e volta ' || coalesce(v_volta_prep, 'logo') || ' -- assim que abrir, um consultor te chama.'
      when 'feriado' then 'Hoje a loja esta fechada ' || public.calendario_motivo_texto('feriado', case when v_motivo_nome in ('Natal', 'Ano Novo', 'Carnaval') then v_motivo_nome end)
        || ', mas a gente volta ' || coalesce(v_volta_prep, 'logo') || ' e um consultor te chama assim que abrir.'
      else 'Hoje a loja esta fechada, mas a gente volta ' || coalesce(v_volta_prep, 'logo') || ' e um consultor te chama assim que abrir.'
    end;
    v_frase_volta := 'Hoje a loja nao abre ' || v_motivo_txt
      || coalesce(' e volta ' || v_volta_txt, '') || '.';
    v_frase_cliente := case v_motivo
        when 'ferias' then 'A loja está de férias'
        when 'feriado_estendido' then 'A loja está fechada por causa do feriado prolongado'
        when 'feriado' then case when v_motivo_nome in ('Natal', 'Ano Novo', 'Carnaval')
          then 'Hoje a loja não abre por causa do ' || v_motivo_nome
          else 'Hoje a loja não abre por causa do feriado' end
        else 'Hoje a loja não abre'
      end
      || ', mas um especialista assume a sua conversa assim que voltarmos' || coalesce(', ' || v_volta_prep, '') || '.';
    v_regra := 'SITUACAO DA LOJA: FECHADA hoje ' || v_motivo_txt || '. '
      || coalesce('Volta a atender ' || v_volta_txt || '.', 'A data da volta ainda nao esta no calendario: diga que um consultor procura o cliente assim que a loja voltar.');
  elsif v_mudou then
    v_frase_volta := 'A loja so volta ' || coalesce(v_volta_txt, 'depois dos dias sem atendimento')
      || coalesce(', porque ' || v_caminho, '') || '.';
    v_exemplo := 'A loja ja fechou por hoje e so volta ' || coalesce(v_volta_prep, 'depois do feriado')
      || ' -- assim que abrir, um consultor te chama.';
    v_regra := 'SITUACAO DA LOJA: FECHADA agora (fora do horario de funcionamento). '
      || 'Ela so volta a atender ' || coalesce(v_volta_txt, 'depois dos dias sem atendimento')
      || coalesce(', porque ' || v_caminho, '') || '.';
  end if;

  if v_regra is not null then
    v_regra := 'REGRA DE HORARIO, acima de qualquer outra linha deste prompt: a SITUACAO DA LOJA abaixo foi calculada agora pelo sistema, juntando o horario de funcionamento com o calendario da loja (feriados, ferias e dias em que ela nao abre). Use so ela para saber se a loja esta aberta e quando volta -- nunca calcule pelo Horario de funcionamento. Ignore a linha Horario de atendimento, ela nao e o horario da loja.'
      || chr(10) || v_regra || chr(10)
      || 'Com a loja FECHADA, o consultor procura o cliente quando a loja voltar: diga o dia e o horario da volta da SITUACAO DA LOJA e nunca prometa contato antes disso. '
      || 'O motivo do fechamento so aparece quando o cliente quiser visitar ou marcar visita, quando voce for passar a conversa para o consultor ou quando ele perguntar se a loja esta aberta -- nunca no comeco da conversa e nunca solto numa resposta. '
      || 'Nessas horas diga numa frase so o motivo e o dia da volta, do seu jeito (ex.: "' || v_exemplo || '"). '
      || case when v_festa then 'Em data festiva, pode desejar boas festas com naturalidade, uma vez so. ' else '' end
      || 'Nunca marque visita em dia sem atendimento: o primeiro horario possivel e o da volta. '
      || 'No resto, atenda normalmente: tire duvidas, mande fotos e fale dos carros.';
  end if;

  return jsonb_build_object(
    'versao', 1,
    'hoje', v_hoje,
    'hora_local', v_hora,
    'aberta_agora', v_aberta,
    'aberta_pelo_horario_semanal', v_aberta_semanal,
    'fechada_pelo_calendario', v_fechada_cal,
    'motivo', case when v_fechada_cal then v_motivo end,
    'motivo_nome', case when v_fechada_cal then v_motivo_nome end,
    'fecha_hoje_as', case when v_aberta then coalesce(v_fecha, '23:59') end,
    'volta_em', case when v_aberta or v_volta is null then null else v_volta::text || coalesce('T' || v_volta_abre, '') end,
    'volta_texto', case when v_aberta then null else v_volta_txt end,
    'calendario_mudou_a_volta', coalesce(v_mudou, false),
    'regra_horario', v_regra,
    'dias_sem_atendimento', v_dias,
    'frase_volta', v_frase_volta,
    'frase_cliente', v_frase_cliente,
    'fechamentos', v_fechamentos
  );
exception when others then
  return jsonb_build_object('versao', 1, 'erro', sqlerrm);
end;
$$;

-- Coluna calculada para o n8n: stores?select=business_hours,...,situacao_calendario
create or replace function public.situacao_calendario(public.stores)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select public.situacao_da_loja($1.tenant_id, now())
$$;

-- Quem lê só enxerga o que já podia ver (as funções rodam com a permissão de
-- quem chama, e as tabelas têm RLS). tenant_context é executável por anon, e
-- ele passa a chamar situacao_da_loja: a permissão precisa existir para não
-- derrubar a chamada.
grant execute on function public.feriados_do_ano(int) to anon, authenticated, service_role;
grant execute on function public.calendario_da_loja(uuid, date, date) to anon, authenticated, service_role;
grant execute on function public.calendario_fmt_hora(text) to anon, authenticated, service_role;
grant execute on function public.calendario_fmt_dia(date, date, boolean) to anon, authenticated, service_role;
grant execute on function public.calendario_motivo_texto(text, text) to anon, authenticated, service_role;
grant execute on function public.situacao_da_loja(uuid, timestamptz) to anon, authenticated, service_role;
grant execute on function public.situacao_calendario(public.stores) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
