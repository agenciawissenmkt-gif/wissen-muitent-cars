-- 0060_opcionais_carro_e_ficha_moto.sql
--
-- Cadastro mais completo.
--
-- 1. Carro: zonas do ar-condicionado (o ar continua dizendo se e Manual ou
--    Digital), central multimidia, comandos no volante, trava eletrica e rodas de
--    liga leve. Direcao e vidros eletricos ja existiam.
--    O "Dual zone" que estava no campo do ar vira ar Digital + Dual zone.
--
-- 2. Moto: numero de marchas, tipo de motor, refrigeracao, alimentacao, tipo de
--    partida e freio dianteiro/traseiro. partida_eletrica continua existindo (o
--    painel grava Sim quando o tipo de partida e eletrico) para quem ja le ela.
--
-- 3. api_cars (busca da Julia) devolve os campos novos -- so os preenchidos, e
--    os de moto so na moto. simulador_sincroniza copia os campos novos.
--
-- As duas funcoes sao alteradas por remendo na definicao viva (como a 0011 e a
-- 0031): o resto delas fica exatamente como esta no banco.

-- 1 e 2. Colunas ------------------------------------------------------------------

alter table public.cars
  add column if not exists ar_zonas text,
  add column if not exists central_multimidia text,
  add column if not exists comandos_volante text,
  add column if not exists trava_eletrica text,
  add column if not exists rodas_liga_leve text,
  add column if not exists marchas smallint,
  add column if not exists motor_tipo text,
  add column if not exists refrigeracao text,
  add column if not exists alimentacao text,
  add column if not exists tipo_partida text,
  add column if not exists freio_dianteiro text,
  add column if not exists freio_traseiro text;

alter table public.cars drop constraint if exists cars_marchas_check;
alter table public.cars add constraint cars_marchas_check check (marchas is null or marchas between 1 and 8);

comment on column public.cars.ar_zonas is 'So carro: Uma zona, Dual zone, Três zonas ou Quatro zonas.';
comment on column public.cars.central_multimidia is 'So carro: Sim, Sim, com GPS ou Não possui.';
comment on column public.cars.comandos_volante is 'So carro: Sim ou Não.';
comment on column public.cars.trava_eletrica is 'So carro: Sim ou Não.';
comment on column public.cars.rodas_liga_leve is 'So carro: Sim ou Não.';
comment on column public.cars.marchas is 'So moto: numero de marchas (1 a 8). Vazio em moto automatica (CVT).';
comment on column public.cars.motor_tipo is 'So moto: Monocilíndrico, Bicilíndrico em linha, Bicilíndrico em V, Bicilíndrico boxer, Tricilíndrico, Quatro cilindros ou Elétrico.';
comment on column public.cars.refrigeracao is 'So moto: Ar, Ar e óleo ou Líquida.';
comment on column public.cars.alimentacao is 'So moto: Injeção eletrônica ou Carburador.';
comment on column public.cars.tipo_partida is 'So moto: Elétrica, Elétrica e pedal ou Pedal.';
comment on column public.cars.freio_dianteiro is 'So moto: Disco, Disco duplo ou Tambor.';
comment on column public.cars.freio_traseiro is 'So moto: Disco ou Tambor.';

-- "Dual zone" era uma das opcoes do proprio campo do ar. Agora o ar diz o tipo e
-- as zonas ficam no campo delas.
update public.cars
   set ar_zonas = 'Dual zone', air_conditioning = 'Digital'
 where ar_zonas is null
   and lower(btrim(coalesce(air_conditioning, ''))) in ('dual zone', 'digital dual zone');

-- 3. Funcoes -------------------------------------------------------------------------

do $$
declare
  v_def text;
  v_novo text;
  a_carro constant text := '|| jsonb_build_object(''tipo_veiculo'', c.tipo_veiculo)';
  a_moto constant text := '''freio_abs'', c.freio_abs, ''partida_eletrica'', c.partida_eletrica))';
  a_cols constant text := 'tipo_veiculo, cilindrada_cc, estilo_moto, freio_abs, partida_eletrica)';
  a_vals constant text := 'c.tipo_veiculo, c.cilindrada_cc, c.estilo_moto, c.freio_abs, c.partida_eletrica';
begin
  -- api_cars
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'api_cars';
  if v_def is null then raise exception 'api_cars nao existe neste banco'; end if;

  if position('''trava_eletrica''' in v_def) > 0 then
    raise notice 'api_cars ja devolve os campos novos.';
  else
    if (length(v_def) - length(replace(v_def, a_carro, ''))) / length(a_carro) <> 1 then
      raise exception 'api_cars mudou de forma: ancora do tipo_veiculo nao encontrada uma unica vez';
    end if;
    if (length(v_def) - length(replace(v_def, a_moto, ''))) / length(a_moto) <> 1 then
      raise exception 'api_cars mudou de forma: ancora dos campos de moto nao encontrada uma unica vez';
    end if;
    -- jsonb_build_object aceita no maximo 100 argumentos e o objeto principal ja
    -- esta perto disso: os campos novos entram em objetos proprios, sem os nulos.
    v_novo := replace(v_def, a_carro,
      '|| jsonb_strip_nulls(jsonb_build_object(''ar_zonas'', c.ar_zonas, ''central_multimidia'', c.central_multimidia, '
      || '''comandos_volante'', c.comandos_volante, ''trava_eletrica'', c.trava_eletrica, ''rodas_liga_leve'', c.rodas_liga_leve))'
      || E'\n      ' || a_carro);
    v_novo := replace(v_novo, a_moto,
      '''freio_abs'', c.freio_abs, ''partida_eletrica'', c.partida_eletrica, '
      || '''marchas'', c.marchas, ''motor_tipo'', c.motor_tipo, ''refrigeracao'', c.refrigeracao, '
      || '''alimentacao'', c.alimentacao, ''tipo_partida'', c.tipo_partida, '
      || '''freio_dianteiro'', c.freio_dianteiro, ''freio_traseiro'', c.freio_traseiro))');
    execute v_novo;
  end if;

  -- simulador_sincroniza
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'simulador_sincroniza';
  if v_def is null then raise exception 'simulador_sincroniza nao existe neste banco'; end if;

  if position('trava_eletrica' in v_def) > 0 then
    raise notice 'simulador_sincroniza ja copia os campos novos.';
  else
    if position(a_cols in v_def) = 0 or position(a_vals in v_def) = 0 then
      raise exception 'simulador_sincroniza mudou de forma: ancoras da copia de carros nao encontradas';
    end if;
    v_novo := replace(v_def, a_cols,
      'tipo_veiculo, cilindrada_cc, estilo_moto, freio_abs, partida_eletrica,'
      || E'\n    ar_zonas, central_multimidia, comandos_volante, trava_eletrica, rodas_liga_leve,'
      || E'\n    marchas, motor_tipo, refrigeracao, alimentacao, tipo_partida, freio_dianteiro, freio_traseiro)');
    v_novo := replace(v_novo, a_vals,
      a_vals || ','
      || E'\n    c.ar_zonas, c.central_multimidia, c.comandos_volante, c.trava_eletrica, c.rodas_liga_leve,'
      || E'\n    c.marchas, c.motor_tipo, c.refrigeracao, c.alimentacao, c.tipo_partida, c.freio_dianteiro, c.freio_traseiro');
    execute v_novo;
  end if;
end;
$$;
