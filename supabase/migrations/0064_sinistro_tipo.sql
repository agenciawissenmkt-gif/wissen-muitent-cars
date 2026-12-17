-- Sinistro do carro: a loja marca na Procedencia se o carro POSSUI sinistro,
-- tem INDICIO de sinistro ou e RECUPERADO de sinistro (R/S).
--
-- Antes so existia cars.sinistro (true/false), sem campo no cadastro: ficava
-- sempre false e a Julia respondia "Nao, ela nao tem sinistro." (regra 3) para
-- todo carro sem PDF de historico.
--
-- 1. cars.sinistro_tipo ('possui' | 'indicio' | 'recuperado' | null). O gatilho
--    mantem cars.sinistro = (sinistro_tipo is not null), para o que ja le o
--    booleano continuar certo.
-- 2. api_cars (ferramenta "Detalhes do carro" da Julia) devolve sinistro_tipo
--    por extenso: possui_sinistro, indicio_de_sinistro, recuperado_de_sinistro.
-- 3. Prompt (os 5 modelos): regra 1 responde cada tipo do jeito certo, regra 3
--    responde "nao e recuperada de sinistro" quando perguntam de R/S.
-- Aplicada em producao em 17/12 (idempotente).

alter table public.cars add column if not exists sinistro_tipo text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cars_sinistro_tipo_check') then
    alter table public.cars add constraint cars_sinistro_tipo_check
      check (sinistro_tipo in ('possui', 'indicio', 'recuperado'));
  end if;
end $$;

comment on column public.cars.sinistro_tipo is
  'Sinistro marcado pela loja: possui, indicio ou recuperado (R/S). Null = sem sinistro. cars.sinistro acompanha.';

-- Carro que ja estava com sinistro = true (nenhum hoje) vira "possui".
update public.cars set sinistro_tipo = 'possui'
where sinistro and sinistro_tipo is null;

create or replace function public.cars_sinistro_sync()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Quem grava so o booleano (true) ganha "possui"; mudou o tipo, o tipo manda.
  if tg_op = 'INSERT' then
    if new.sinistro_tipo is null and coalesce(new.sinistro, false) then
      new.sinistro_tipo := 'possui';
    end if;
  elsif new.sinistro_tipo is not distinct from old.sinistro_tipo
        and new.sinistro is distinct from old.sinistro then
    new.sinistro_tipo := case when new.sinistro then coalesce(new.sinistro_tipo, 'possui') end;
  end if;
  new.sinistro := new.sinistro_tipo is not null;
  return new;
end $$;

drop trigger if exists cars_sinistro_sync on public.cars;
create trigger cars_sinistro_sync
  before insert or update of sinistro_tipo, sinistro on public.cars
  for each row execute function public.cars_sinistro_sync();

-- api_cars: acrescenta sinistro_tipo logo depois de sinistro.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.api_cars(uuid,text,text,boolean)'::regprocedure);
  if position('sinistro_tipo' in d) = 0 then
    d := replace(d, $x$'sinistro', coalesce(c.sinistro, false),$x$,
      $x$'sinistro', coalesce(c.sinistro, false),
        'sinistro_tipo', case c.sinistro_tipo
          when 'possui' then 'possui_sinistro'
          when 'indicio' then 'indicio_de_sinistro'
          when 'recuperado' then 'recuperado_de_sinistro' end,$x$);
    if position('sinistro_tipo' in d) = 0 then
      raise exception 'api_cars mudou: nao achei o ponto do sinistro';
    end if;
    execute d;
  end if;
end $$;

-- Prompt da Julia (os 5 modelos).
update prompt_templates set
  template = replace(replace(replace(replace(template,
    '1. MARCADO PELA LOJA. sinistro = true e ele perguntou de sinistro ou batida: diga que sim, curto, sem drama e sem pedir desculpa ("Tem sim, ela tem registro de sinistro.").',
    '1. MARCADO PELA LOJA. sinistro_tipo diz o que a loja marcou e vale quando ele perguntou de sinistro, batida, historico, procedencia, seguradora, R/S ou recuperado. Responda curto, sem drama e sem pedir desculpa: possui_sinistro -- "Tem sim, ela tem registro de sinistro."; indicio_de_sinistro -- "No historico dela aparece um indicio de sinistro." (indicio nao e sinistro confirmado: nunca diga que ela teve sinistro nem que nao tem nada); recuperado_de_sinistro -- "Sim, ela e recuperada de sinistro, o R/S: passou por um sinistro e foi recuperada." (nunca diga que ficou perfeita ou como nova). sinistro = true sem sinistro_tipo: responda como possui_sinistro.'),
    '"Nao, ela nao e de leilao." (batida:',
    '"Nao, ela nao e de leilao." ou, se perguntou de R/S ou recuperado, "Nao, ela nao e recuperada de sinistro." (batida:'),
    '(leilao, batida, sinistro, enchente, km, documentacao)',
    '(leilao, batida, sinistro, R/S, enchente, km, documentacao)'),
    'Perguntou de HISTORICO, laudo, leilao ou batida',
    'Perguntou de HISTORICO, laudo, leilao, sinistro, R/S ou batida'),
  updated_at = now()
where template like '%1. MARCADO PELA LOJA. sinistro = true e ele perguntou de sinistro ou batida%'
  and template not like '%sinistro_tipo%';

-- Separado do update acima: o gatilho trg_lock_prompt le o modelo ja gravado.
update tenant_agents set updated_at = now()
where system_prompt like '%1. MARCADO PELA LOJA. sinistro = true e ele perguntou de sinistro ou batida%'
  and system_prompt not like '%sinistro_tipo%';
