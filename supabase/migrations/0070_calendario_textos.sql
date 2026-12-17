-- 0070: Calendário Wissen -- acertos de texto depois dos testes da 0069.
--
--  * Dia "fechado": a anotação que a loja escreve é só dela. A Júlia diz apenas
--    que a loja está fechada e quando volta (nunca o motivo interno).
--  * Férias: a Júlia sempre fala "férias da loja" (não usa o nome do período).
--  * Feriado prolongado sem nome leva o nome do feriado de verdade que cai no
--    período (o do Natal, não o da véspera).
--  * Períodos: "de X até Y"; e a vírgula que faltava ("..., a loja nao abre").
--  * Vários fechamentos antes da volta aparecem todos na explicação.
--  * Bloco que passa de 30 dias não é mais cortado no dia 30.
--
-- Nada muda na regra de abrir/fechar: só os textos e os nomes.

-- ---------------------------------------------------------------------------
-- 1) Cada dia do calendário (igual à 0069, só o nome do período mudou)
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
          -- férias e dia fechado não ganham nome de feriado
          when r.tipo in ('ferias', 'fechado') then null
          -- feriado sem nome: o feriado que cai dentro do período. Primeiro o
          -- que fecha de verdade (o prolongado de 24 a 27/12 é "Natal", não
          -- "Véspera de Natal"); entre eles, o do próprio dia; depois o primeiro.
          else (
            select f2.nome
            from (
              select * from public.feriados_do_ano(extract(year from r.data_inicio)::int)
              union all
              select * from public.feriados_do_ano(extract(year from r.data_fim)::int)
              where extract(year from r.data_fim) <> extract(year from r.data_inicio)
            ) f2
            where f2.data between r.data_inicio and r.data_fim and f2.tipo <> 'comemorativa'
            order by f2.fecha_por_padrao desc, (f2.data = d.dia) desc, f2.data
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
-- 2) Motivo para o prompt (sem acento, como o resto do prompt)
-- ---------------------------------------------------------------------------
create or replace function public.calendario_motivo_texto(p_motivo text, p_nome text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case p_motivo
    when 'ferias' then 'porque a loja esta de ferias'
    -- a anotação do dia fechado é da loja: não vai para a Júlia
    when 'fechado' then 'porque a loja esta fechada neste dia'
    when 'feriado_estendido' then 'por causa do feriado prolongado' || coalesce(' (' || nullif(btrim(p_nome), '') || ')', '')
    when 'feriado' then case
      when p_nome in ('Natal', 'Ano Novo', 'Carnaval') then 'por causa do ' || p_nome
      when nullif(btrim(p_nome), '') is null then 'por causa do feriado'
      else 'por causa do feriado (' || btrim(p_nome) || ')'
    end
  end
$$;

-- ---------------------------------------------------------------------------
-- 3) A situação da loja num instante: aberta? por quê não? quando volta?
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
  v_feriado_hoje text;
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
  v_cam_per text[] := '{}';
  v_cam_rot text[] := '{}';
  v_caminho text;
  v_festa boolean := false;
  v_exemplo text;
  v_regra text;
  v_dias text;
  v_frase_volta text;
  v_frase_cliente text;
  v_fechamentos jsonb := '[]'::jsonb;
  v_itens text[] := '{}';
  v_periodo text;
  v_rotulo text;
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
  select h.semanal_aberto, h.abre, h.fecha, h.motivo, h.motivo_nome, h.feriado_codigo,
         (select x.data from dias x
           where x.atende and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1),
         (select x.abre from dias x
           where x.atende and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1),
         (select x.data from dias x
           where x.semanal_aberto and (x.data > v_hoje or (v_hora collate "C") < coalesce(x.abre, '00:00'))
           order by x.data limit 1)
    into v_sem_aberto, v_abre, v_fecha, v_motivo, v_motivo_nome, v_feriado_hoje, v_volta, v_volta_abre, v_volta_semanal
  from dias h
  where h.data = v_hoje;

  -- Nome de férias e anotação de dia fechado são da loja: não vão para a Júlia.
  if v_motivo in ('ferias', 'fechado') then
    v_motivo_nome := null;
  end if;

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

  -- Fechamentos do calendário que começam nos próximos 30 dias, em blocos de
  -- dias seguidos (o bloco inteiro, mesmo que passe dos 30 dias).
  for b in
    with dias as materialized (
      select * from public.calendario_da_loja(p_tenant, v_hoje, v_hoje + 120)
    ),
    fech as (
      select x.data, x.motivo, x.motivo_nome,
             coalesce(x.regra_id::text, 'feriado:' || coalesce(x.feriado_codigo, x.data::text)) as chave
      from dias x
      where x.motivo is not null and x.motivo <> 'semanal'
    ),
    ilhas as (
      select f.*, f.data - (row_number() over (partition by f.chave order by f.data))::int as grupo
      from fech f
    ),
    blocos as (
      select min(i.data) as inicio, max(i.data) as fim, min(i.motivo) as motivo,
             (array_agg(i.motivo_nome order by i.data))[1] as nome
      from ilhas i
      group by i.chave, i.grupo
    )
    select bl.*,
      (select x.data from dias x where x.atende and x.data > bl.fim order by x.data limit 1) as volta,
      (select x.abre from dias x where x.atende and x.data > bl.fim order by x.data limit 1) as volta_abre
    from blocos bl
    where bl.inicio <= v_hoje + 30
    order by bl.inicio
  loop
    v_periodo := case when b.fim = b.inicio
        then public.calendario_fmt_dia(b.inicio, v_hoje)
        else 'de ' || public.calendario_fmt_dia(b.inicio, v_hoje) || ' até ' || public.calendario_fmt_dia(b.fim, v_hoje)
      end;
    v_rotulo := case b.motivo
        when 'ferias' then 'ferias da loja'
        when 'feriado_estendido' then coalesce(nullif(btrim(b.nome), '') || ', feriado prolongado', 'feriado prolongado')
        when 'feriado' then coalesce(nullif(btrim(b.nome), ''), 'feriado')
        else 'loja fechada'
      end;
    v_fechamentos := v_fechamentos || jsonb_build_object(
      'inicio', b.inicio, 'fim', b.fim, 'motivo', b.motivo,
      'nome', case when b.motivo in ('ferias', 'fechado') then null else b.nome end,
      'volta_em', case when b.volta is null then null else b.volta::text || coalesce('T' || b.volta_abre, '') end,
      'volta_texto', public.calendario_fmt_dia(b.volta, v_hoje) || coalesce(', às ' || public.calendario_fmt_hora(b.volta_abre), '')
    );
    if b.inicio > v_hoje then
      v_itens := v_itens || (
        v_periodo || ': ' || v_rotulo
        || coalesce(' -- volta ' || public.calendario_fmt_dia(b.volta, v_hoje) || coalesce(', às ' || public.calendario_fmt_hora(b.volta_abre), ''), '')
      );
    end if;
    -- O que está no caminho até a volta (a noite antes de um feriado, por ex.).
    if not v_aberta and not v_fechada_cal and b.inicio > v_hoje
       and (v_volta is null or b.inicio < v_volta) then
      v_cam_per := v_cam_per || v_periodo;
      v_cam_rot := v_cam_rot || v_rotulo;
    end if;
  end loop;

  if coalesce(array_length(v_cam_per, 1), 0) = 1 then
    v_caminho := v_cam_per[1] || ', a loja nao abre (' || v_cam_rot[1] || ')';
  elsif coalesce(array_length(v_cam_per, 1), 0) > 1 then
    v_caminho := 'nestes dias a loja nao abre: '
      || (select string_agg(u.p || ' -- ' || u.r, '; ' order by u.o)
          from unnest(v_cam_per, v_cam_rot) with ordinality as u(p, r, o));
  end if;

  if coalesce(array_length(v_itens, 1), 0) > 0 then
    v_dias := 'DIAS SEM ATENDIMENTO NOS PROXIMOS DIAS (calendario da loja -- nunca marque visita nesses dias; se o cliente quiser vir num deles, diga o motivo numa frase e ofereca o primeiro dia aberto depois): '
      || array_to_string(v_itens, '; ') || '.';
  end if;

  if v_fechada_cal then
    v_motivo_txt := public.calendario_motivo_texto(v_motivo, v_motivo_nome);
    v_festa := coalesce(v_feriado_hoje in ('natal', 'ano_novo', 'vespera_natal', 'vespera_ano_novo'), false)
      or coalesce(v_motivo_nome in ('Natal', 'Ano Novo'), false);
    v_exemplo := case v_motivo
      when 'ferias' then 'A loja esta de ferias e volta ' || coalesce(v_volta_prep, 'logo') || ' -- assim que a gente voltar, um consultor te chama.'
      when 'feriado_estendido' then 'A loja esta fechada por causa do feriado prolongado e volta ' || coalesce(v_volta_prep, 'logo') || ' -- assim que abrir, um consultor te chama.'
      when 'feriado' then 'Hoje a loja esta fechada ' || public.calendario_motivo_texto('feriado', case when v_motivo_nome in ('Natal', 'Ano Novo', 'Carnaval') then v_motivo_nome end)
        || ', mas a gente volta ' || coalesce(v_volta_prep, 'logo') || ' e um consultor te chama assim que abrir.'
      else 'Hoje a loja esta fechada, mas a gente volta ' || coalesce(v_volta_prep, 'logo') || ' e um consultor te chama assim que abrir.'
    end;
    v_frase_volta := case when v_motivo = 'fechado' then 'Hoje a loja esta fechada' else 'Hoje a loja nao abre ' || v_motivo_txt end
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
    v_regra := 'SITUACAO DA LOJA: FECHADA hoje '
      || case when v_motivo = 'fechado'
           then '(a loja marcou este dia como fechado; ao cliente, diga so que a loja esta fechada hoje, sem dar motivo)'
           else v_motivo_txt end
      || '. '
      || coalesce('Volta a atender ' || v_volta_txt || '.', 'A data da volta ainda nao esta no calendario: diga que um consultor procura o cliente assim que a loja voltar.');
  elsif v_mudou then
    v_frase_volta := 'A loja so volta ' || coalesce(v_volta_txt, 'depois dos dias sem atendimento')
      || coalesce(', porque ' || v_caminho, '') || '.';
    v_exemplo := 'Agora a loja esta fechada e so volta ' || coalesce(v_volta_prep, 'depois do feriado')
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

grant execute on function public.calendario_da_loja(uuid, date, date) to anon, authenticated, service_role;
grant execute on function public.calendario_motivo_texto(text, text) to anon, authenticated, service_role;
grant execute on function public.situacao_da_loja(uuid, timestamptz) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
