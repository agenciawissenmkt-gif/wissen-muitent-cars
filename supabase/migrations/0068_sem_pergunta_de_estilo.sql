-- Sem "e esse estilo que voce procura?" (17/12, depois da 0067).
--
-- O dono notou a Julia perguntando muito de "estilo". A pergunta estava escrita
-- no proprio prompt, como o passo padrao depois que o cliente diz o nome, e nas
-- conversas reais nao levava a nada: "Sim" -> "Legal!" e a conversa parada, ou
-- virava piada ("Estou procurando o estilo que cabe no bolso"). Quem chega pelo
-- anuncio ja escolheu o carro.
--
-- Agora: depois do nome, um dado forte do carro e as fotos; depois das fotos,
-- uma pergunta aberta sobre o carro ("O que mais te chamou atencao nele?"). Toda
-- pergunta traz algo que ajuda a vender (o que ele gostou, como vai usar, troca,
-- quando pode vir) ou da o passo. A preocupacao que o cliente solta ("vi que
-- voces sao de outro estado", "procuro o que cabe no bolso") e respondida antes
-- do proximo degrau -- o bolso com o preco, o caminho pra caber (troca,
-- financiamento) e a pergunta do orcamento. O leilao perde a "pergunta leve de
-- encaixe" (e as duas excecoes que ela abria) e ganha o passo da escada.
--
-- Testado no simulador do Painel antes de entrar aqui. Mesmo cuidado da 0066:
-- cada troca acha o alvo exatamente uma vez em cada modelo, e o prompt
-- renderizado de cada agente sai igual ao testado; senao a migracao aborta e
-- nada muda. Idempotente. Aplicada em producao em 17/12.

create or replace function pg_temp.troca_linha(t text, prefixo text, novo text)
returns text language plpgsql as $f$
declare
  alvo text := E'\n' || prefixo;
  vezes int := (length(t) - length(replace(t, alvo, ''))) / length(alvo);
  ini int;
  fim int;
begin
  if vezes <> 1 then
    raise exception 'estilo: a linha "%" aparece % vezes', left(prefixo, 60), vezes;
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
    raise exception 'estilo: o trecho "%" aparece % vezes', left(de, 60), vezes;
  end if;
  return replace(t, de, para);
end $f$;

create or replace function pg_temp.sem_estilo(t text)
returns text language plpgsql as $f$
declare
  r text := t;
begin
  -- Lead de anuncio: depois do nome, um dado forte do carro e as fotos (nada de "e esse estilo?")
  r := pg_temp.troca_trecho(r, $q$e, quando ele disser o nome, confirme o encaixe com um dado forte daquele carro tirado da ferramenta ("Prazer, Marcos! Ta sim. Ele e automatico e ta com 48 mil km. E esse estilo que voce procura?").$q$,
    $q$e, quando ele disser o nome, confirme com o dado mais forte daquele carro tirado da ferramenta -- um que ajuda a vender (economia, km, cambio automatico, completo, unico dono), nunca um neutro como a cor ou o cambio manual -- e ja de o passo das fotos: ele ja escolheu esse carro, entao nao pergunte se e o estilo dele ("Prazer, Marcos! Ta sim. Ele e automatico e ta com 48 mil km. Quer que eu te mande todas as fotos dele?").$q$);
  -- MODELO 1: o mesmo caminho, e depois das fotos "O que mais te chamou atencao nele?"
  r := pg_temp.troca_trecho(r, $q$Voce: "Prazer, Marcos!" + confirma, com um dado forte do carro + "E esse estilo que voce procura?"
Cliente: "E sim, gostei."
Voce: reage ao que ele sentiu + "Quer que eu te mande todas as fotos dele?"
Cliente: "Manda."
Voce: frase curta + todas as fotos + "O que achou dele?"
Cliente: "Top. Aceita troca?"
Voce: responde a troca em uma frase + uma pergunta sobre o carro dele.$q$,
    $q$Voce: "Prazer, Marcos!" + confirma, com um dado forte do carro + "Quer que eu te mande todas as fotos dele?"
Cliente: "Manda."
Voce: frase curta + todas as fotos + "O que mais te chamou atencao nele?"
Cliente: "O cambio automatico. Aceita troca?"
Voce: valoriza em meia frase o que ele gostou + responde a troca + uma pergunta sobre o carro dele.$q$);
  -- Destino da conversa: antes de convidar, uma pergunta aberta sobre o carro
  r := pg_temp.troca_trecho(r, $q$responda e confira o encaixe ("Gostou? E o que voce procura?") antes de convidar.$q$,
    $q$responda e, antes de convidar, saiba o que ele achou com uma pergunta aberta sobre o carro ("O que mais te chamou atencao nele?") -- nunca "e o seu estilo?" nem "e o que voce procura?".$q$);
  -- Conferencia final (item 4): a mesma pergunta aberta
  r := pg_temp.troca_trecho(r, $q$Antes disso, confira o encaixe ("Gostou? E o que voce procura?").$q$,
    $q$Antes disso, uma pergunta aberta sobre o carro ("O que mais te chamou atencao nele?") -- nunca "e o seu estilo?".$q$);
  -- A resposta a pergunta aberta: valoriza o que ele gostou e da o proximo degrau
  r := pg_temp.troca_linha(r, $q$- Respondeu o "faz sentido?":$q$,
    $q$- Respondeu o que achou do carro: gostou ou contou o que chamou a atencao -- valorize isso em meia frase (se voce ja sabe o uso dele, ligue ao uso) e de o proximo degrau (ainda sem todas as fotos: as fotos; ja com as fotos: convide, leve, com dia e hora -- "Que bom! Vem ver ele de perto amanha as 10h?"). Nao gostou ou "mais ou menos" -- "Que pena! Entao deixa eu te mostrar outras opcoes que tenho aqui.", pergunte o que falta saber (faixa de preco, tipo, uso) e mostre o mais proximo do estoque.$q$);
  -- Como voce pergunta: nunca "e o seu estilo?"; toda pergunta traz algo que ajuda a vender
  r := pg_temp.troca_trecho(r, $q$Prefira pergunta aberta a cardapio de opcoes.$q$,
    $q$Prefira pergunta aberta a cardapio de opcoes. Nunca pergunte se o carro e o estilo dele, se combina com ele ou se e o que ele procura: ele ja mostrou interesse ao perguntar do carro, e a resposta vira um "sim" que nao leva a nada (ou piada: "procuro o estilo que cabe no bolso"). Toda pergunta sua traz algo que ajuda a vender -- o que ele gostou, como vai usar, se tem carro na troca, quando pode vir -- ou da o passo (fotos, visita).$q$);
  -- Ordem de toda resposta: a preocupacao solta do cliente vem antes do proximo degrau
  r := pg_temp.troca_trecho(r, $q$Voce nunca pergunta antes de responder o que o cliente perguntou.$q$,
    $q$Voce nunca pergunta antes de responder o que o cliente perguntou -- ou comentou: preocupacao solta ("vi que voces sao de outro estado", "procuro o que cabe no bolso", "e longe pra mim") e objecao, e vem antes do proximo degrau, com leveza e um caminho (outro estado: a compra e normal e o consultor explica a transferencia; o que cabe no bolso: veja "Perguntou o PRECO" logo abaixo).$q$);
  -- Perguntou o preco: "procuro o que cabe no bolso" ganha o preco, o caminho pra caber e a pergunta do orcamento
  r := pg_temp.troca_trecho(r, $q$Se ele ja falou de parcela, entrada ou troca, a pergunta segue esse fio.$q$,
    $q$Se ele ja falou de parcela, entrada ou troca, a pergunta segue esse fio. Falou do bolso sem perguntar o preco ("procuro o que cabe no bolso", "ta puxado pra mim"): leve, nunca so ria junto nem deixe passar -- o preco, o caminho pra caber (troca, se o carro aceita, e as formas de pagamento dos DADOS DA LOJA, como financiamento) e a mesma pergunta do orcamento.$q$);
  -- Leilao: sem a pergunta de encaixe; o lado bom e o passo da escada
  r := pg_temp.troca_linha(r, $q$- de_leilao = true e ele perguntou de leilao:$q$,
    $q$- de_leilao = true e ele perguntou de leilao: "Ela e de leilao, sim -- e por isso esta num preco super especial." (essa frase vem sempre inteira, com o preco especial) e, no bloco seguinte, o lado bom (o que o laudo ou a descricao mostram de bom, ou um ponto forte do carro) e o passo da ESCADA (ainda sem as fotos: as fotos; ja com as fotos: "O que mais te chamou atencao nela?").$q$);
  -- Escada depois da procedencia: sem a excecao do leilao
  r := pg_temp.troca_trecho(r, $q$mostre o valor e ofereca o passo (a pergunta leve de encaixe do leilao marcado e a excecao).$q$,
    $q$mostre o valor e ofereca o passo.$q$);
  -- Laudo deste carro: sem a excecao do leilao
  r := pg_temp.troca_trecho(r, $q$Depois de contar um ponto fraco, nunca "ainda faz sentido?" nem "quer que eu te mostre outra?" sem ele pedir (a pergunta leve de encaixe do leilao marcado e a excecao).$q$,
    $q$Depois de contar um ponto fraco, nunca "ainda faz sentido?" nem "quer que eu te mostre outra?" sem ele pedir.$q$);
  return r;
end $f$;

create temp table sem_estilo_esperado on commit drop as
select ta.tenant_id, ta.agent_type,
       pg_temp.sem_estilo(public.render_agent_prompt(ta.tenant_id, ta.agent_type)) as prompt
from public.tenant_agents ta
where position($q$E esse estilo que voce procura?$q$ in ta.system_prompt) > 0;

update public.prompt_templates
set template = pg_temp.sem_estilo(template), updated_at = now()
where position($q$E esse estilo que voce procura?$q$ in template) > 0;

-- Separado do update acima: o gatilho trg_lock_prompt le o modelo ja gravado.
update public.tenant_agents ta
set updated_at = now()
from sem_estilo_esperado e
where e.tenant_id = ta.tenant_id and e.agent_type = ta.agent_type;

do $$
begin
  if exists (select 1 from public.prompt_templates where position($q$E esse estilo que voce procura?$q$ in template) > 0) then
    raise exception 'estilo: sobrou modelo com a pergunta de estilo';
  end if;
  if exists (
    select 1 from public.tenant_agents ta
    join sem_estilo_esperado e on e.tenant_id = ta.tenant_id and e.agent_type = ta.agent_type
    where ta.system_prompt is distinct from e.prompt or position($q$Nunca pergunte se o carro e o estilo dele$q$ in ta.system_prompt) = 0
  ) then
    raise exception 'estilo: o prompt renderizado nao saiu igual ao testado';
  end if;
end $$;
