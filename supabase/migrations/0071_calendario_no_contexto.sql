-- 0071: a Júlia recebe a situação da loja pronta no tenant_context.
--
-- Separada da 0069/0070 de propósito: primeiro as funções do calendário entram e são
-- testadas (resultado e tempo); só depois o tenant_context, que roda a cada
-- mensagem da Júlia, passa a chamá-las. situacao_da_loja nunca lança erro.

-- ---------------------------------------------------------------------------
-- A Júlia recebe a situação pronta no tenant_context (campo calendario)
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text := pg_get_functiondef('public.tenant_context(bigint,bigint)'::regprocedure);
  v_velho text := $v$'followup_ativo', s.followup_ativo,$v$;
  v_novo text := $v$'followup_ativo', s.followup_ativo,
    -- 0069: aberta agora, motivo do fechamento e quando volta, ja calculados
    -- com o horario semanal e o calendario da loja (feriados, ferias...).
    'calendario', public.situacao_da_loja(t.id, now()),$v$;
begin
  if position('public.situacao_da_loja(' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_velho, ''))) / length(v_velho) <> 1 then
    raise exception 'tenant_context mudou: o trecho de followup_ativo nao aparece uma unica vez';
  end if;
  execute replace(v_def, v_velho, v_novo);
end;
$$;

notify pgrst, 'reload schema';
