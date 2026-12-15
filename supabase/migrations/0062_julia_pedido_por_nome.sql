-- Julia: pedido por nome so promete avisar quem esta na EQUIPE DA LOJA.
--
-- 15/12 (JC CAR, conversa 147): o cliente pediu "a Marcia", que nao trabalha na
-- loja, e a Julia respondeu "Vou avisar a Marcia que voce chamou". O paragrafo
-- NAO E CLIENTE mandava avisar qualquer nome citado. Agora: nome da equipe (ou
-- parecido, Tiago/Thiago) -> avisa e transfere para a pessoa; nome que nao e da
-- equipe -> diz que nao conhece e passa para o dono ([TRANSFERIR:pedido_nome|dono]).
--
-- A lista da equipe e a regra completa entram no fim do prompt pelo fluxo da
-- Julia no n8n (painel empresarial, /api/cron/julia-equipe). Aqui so o texto do
-- modelo; o gatilho trg_lock_prompt regera o prompt de cada loja a partir dele.
-- Aplicada em producao em 15/12 pelo SQL abaixo (idempotente).

update prompt_templates set
  template = replace(replace(template,
    'dizendo que vai avisar (',
    'dizendo que vai avisar -- so quando a pessoa estiver na EQUIPE DA LOJA (lista no fim deste prompt; nome parecido vale: Tiago/Thiago); nome que nao esta na lista: diga que nao conhece ninguem com esse nome na loja e que vai passar para o dono, nunca prometa avisar quem nao e da equipe ('),
    '[TRANSFERIR:pedido_nome|nome] -- ou',
    '[TRANSFERIR:pedido_nome|nome] (o primeiro nome como esta na EQUIPE DA LOJA; nome que nao e da equipe: [TRANSFERIR:pedido_nome|dono]) -- ou'),
  updated_at = now()
where template like '%dizendo que vai avisar (%'
  and template not like '%so quando a pessoa estiver na EQUIPE DA LOJA%';

-- Separado do update acima: o gatilho le o modelo ja gravado.
update tenant_agents set updated_at = now()
where system_prompt like '%dizendo que vai avisar (%'
  and system_prompt not like '%so quando a pessoa estiver na EQUIPE DA LOJA%';
