-- R/S, sinistro e leilao no roteiro da loja (17/12, depois da 0066).
--
-- O dono mostrou como quer: "Esse veiculo tem RS no documento, recuperacao de
-- sinistro, porem o veiculo esta em perfeitas condicoes e nada abalou sua
-- estrutura, por esse motivo estamos vendendo este veiculo num preco super
-- especial." A Julia passa a responder assim, em tres frases: o registro no
-- documento, a virada pro lado bom ("mas"/"porem") e o preco especial. Sinistro
-- e leilao seguem o mesmo caminho.
--
-- "Perfeitas condicoes" e "nada abalou a estrutura" so quando o laudo
-- (apontamentos ou texto do PDF) ou a descricao do carro dizem isso -- sem isso,
-- a virada e o que todo R/S a venda tem: passou pela vistoria e esta
-- regularizado. Testado no simulador do Painel (R/S com e sem laudo, sinistro,
-- leilao e cliente com receio) antes de entrar aqui.
--
-- Mesmo cuidado da 0066: cada troca acha o alvo exatamente uma vez em cada
-- modelo, e o prompt renderizado de cada agente sai igual ao testado; senao a
-- migracao aborta e nada muda. Idempotente. Aplicada em producao em 17/12.

create or replace function pg_temp.troca_linha(t text, prefixo text, novo text)
returns text language plpgsql as $f$
declare
  alvo text := E'\n' || prefixo;
  vezes int := (length(t) - length(replace(t, alvo, ''))) / length(alvo);
  ini int;
  fim int;
begin
  if vezes <> 1 then
    raise exception 'procedencia: a linha "%" aparece % vezes', left(prefixo, 60), vezes;
  end if;
  ini := position(alvo in t) + 1;
  fim := position(E'\n' in substr(t, ini));
  if fim = 0 then
    return left(t, ini - 1) || novo;
  end if;
  return left(t, ini - 1) || novo || substr(t, ini + fim - 1);
end $f$;

create or replace function pg_temp.troca_trecho(t text, de text, para text)
returns text language plpgsql as $f$
declare
  vezes int := (length(t) - length(replace(t, de, ''))) / length(de);
begin
  if vezes <> 1 then
    raise exception 'procedencia: o trecho "%" aparece % vezes', left(de, 60), vezes;
  end if;
  return replace(t, de, para);
end $f$;

create or replace function pg_temp.roteiro_rs(t text)
returns text language plpgsql as $f$
declare
  r text := t;
begin
  -- R/S no roteiro da loja: "tem R/S no documento" / "mas esta em perfeitas condicoes" / "preco super especial"
  r := pg_temp.troca_linha(r, $q$- recuperado_de_sinistro (R/S):$q$,
    $q$- recuperado_de_sinistro (R/S): o jeito da loja, sempre nessas tres frases curtas, nessa ordem: 1) "Ele tem R/S no documento, sim -- recuperacao de sinistro." 2) a virada pro lado bom, numa frase so e com a seguranca de quem conhece o carro -- sem "o historico aponta" e sem listar o laudo: "Mas ele esta em perfeitas condicoes e nada abalou a estrutura dele." 3) o preco: "Por isso estamos vendendo ele num preco super especial." A frase 2 vem do que a loja informou deste carro: "perfeitas condicoes" e "nada abalou a estrutura" so se o laudo (apontamentos ou laudo_texto) ou a descricao dele disserem isso. Sem isso, a frase 2 e o que todo R/S a venda tem: "Mas ele passou pela vistoria pra voltar a rodar e esta todo regularizado." As tres frases sempre -- a do preco nunca fica de fora. Clareza, so se ele perguntar o que e R/S: e o carro que teve um sinistro indenizado pela seguradora e voltou a rodar regularizado, com vistoria aprovada; o registro fica no documento, e por isso ele sai mais em conta que um igual sem registro.$q$);
  -- O exemplo inteiro, no mesmo roteiro (com e sem laudo)
  r := pg_temp.troca_linha(r, $q$  Exemplo da resposta inteira (perguntou$q$,
    $q$  Exemplo da resposta inteira (perguntou "tem sinistro ou leilao?" de um R/S que nao e de leilao e cujo laudo diz que o R/S nao afetou a estrutura e que ele esta em perfeito estado): "O Versa tem R/S no documento, sim -- recuperacao de sinistro -- e nao e de leilao." / "Mas ele esta em perfeitas condicoes e nada abalou a estrutura dele." / "Por isso estamos vendendo ele num preco super especial." / e o passo da ESCADA (ainda sem as fotos: as fotos e "O que achou dele?"). R/S sem nada no laudo nem na descricao: a segunda frase vira "Mas ele passou pela vistoria pra voltar a rodar e esta todo regularizado.". Confirmar o R/S e parar ali, ou trocar a frase do preco pela lista do laudo, e resposta pela metade.$q$);
  -- Sinistro: o mesmo caminho (documento, lado bom, preco especial)
  r := pg_temp.troca_linha(r, $q$- possui_sinistro:$q$,
    $q$- possui_sinistro: "Ela tem registro de sinistro no documento, sim -- prefiro te contar logo de cara." + o lado bom que a loja informou (laudo ou descricao: estrutura, estado, reparo, manutencao; sem isso, um ponto forte do carro ou "aqui voce confere ela de pertinho") + o preco: "Por isso ela esta num preco super especial."$q$);
  -- Leilao: o mesmo caminho, com a pergunta leve de encaixe
  r := pg_temp.troca_linha(r, $q$- de_leilao = true e ele perguntou de leilao:$q$,
    $q$- de_leilao = true e ele perguntou de leilao: "Ela e de leilao, sim -- e por isso esta num preco super especial." e, no bloco seguinte, o lado bom (o que o laudo ou a descricao mostram de bom, ou um ponto forte do carro) e a pergunta leve de encaixe "Ela se encaixa no que voce ta procurando?" (ela faz parte da resposta).$q$);
  -- A virada com "mas"/"porem" e o jeito certo de sair da noticia dificil
  r := pg_temp.troca_linha(r, $q$- A NOTICIA DIFICIL NUNCA E A ULTIMA PALAVRA:$q$,
    $q$- A NOTICIA DIFICIL NUNCA E A ULTIMA PALAVRA: depois de R/S, sinistro, indicio, leilao, multa ou IPVA em aberto, vire na hora pro lado bom com um "mas" ou "porem" e feche com o preco especial, um ponto forte ou o passo. Nunca termine no problema, com "infelizmente", desculpa ou "ainda faz sentido?" -- pergunta que convida o nao.$q$);
  -- O lado bom so do que a loja informou (laudo ou descricao)
  r := pg_temp.troca_linha(r, $q$- POSITIVA, NUNCA INVENTADA:$q$,
    $q$- POSITIVA, NUNCA INVENTADA: motivo do sinistro, monta, reparo, tipo de leilao, estado, "perfeitas condicoes" e "nada abalou a estrutura" so se estiver escrito no laudo deste carro (apontamentos ou laudo_texto) ou na descricao dele -- e ai use a favor, com seguranca, do jeito da loja ("Mas ele esta em perfeitas condicoes e nada abalou a estrutura dele."). Por conta propria nunca diga que esta perfeita, como nova, que a estrutura nao foi afetada, que nunca bateu nem que o seguro ou o banco aceitam.$q$);
  -- Conferencia final (item 8): a virada e o preco especial
  r := pg_temp.troca_trecho(r, $q$o lado bom com o valor (o que o laudo mostra de bom, o preco mais em conta por esse historico ou um ponto forte do carro)$q$,
    $q$a virada pro lado bom ("mas", "porem": o que o laudo ou a descricao mostram de bom, ou um ponto forte do carro) e o preco especial por esse historico$q$);
  return r;
end $f$;

create temp table roteiro_rs_esperado on commit drop as
select ta.tenant_id, ta.agent_type,
       pg_temp.roteiro_rs(public.render_agent_prompt(ta.tenant_id, ta.agent_type)) as prompt
from public.tenant_agents ta
where position($q$- recuperado_de_sinistro (R/S): "Ela e R/S, sim, recuperada de sinistro$q$ in ta.system_prompt) > 0;

update public.prompt_templates
set template = pg_temp.roteiro_rs(template), updated_at = now()
where position($q$- recuperado_de_sinistro (R/S): "Ela e R/S, sim, recuperada de sinistro$q$ in template) > 0;

-- Separado do update acima: o gatilho trg_lock_prompt le o modelo ja gravado.
update public.tenant_agents ta
set updated_at = now()
from roteiro_rs_esperado e
where e.tenant_id = ta.tenant_id and e.agent_type = ta.agent_type;

do $$
begin
  if exists (select 1 from public.prompt_templates where position($q$- recuperado_de_sinistro (R/S): "Ela e R/S, sim, recuperada de sinistro$q$ in template) > 0) then
    raise exception 'roteiro R/S: sobrou modelo com a regra antiga';
  end if;
  if exists (
    select 1 from public.tenant_agents ta
    join roteiro_rs_esperado e on e.tenant_id = ta.tenant_id and e.agent_type = ta.agent_type
    where ta.system_prompt is distinct from e.prompt or position($q$Ele tem R/S no documento, sim -- recuperacao de sinistro.$q$ in ta.system_prompt) = 0
  ) then
    raise exception 'roteiro R/S: o prompt renderizado nao saiu igual ao testado';
  end if;
end $$;
