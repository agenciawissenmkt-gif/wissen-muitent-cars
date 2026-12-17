-- Procedencia que a loja marca no cadastro e a Julia nao via: chave reserva,
-- manual do proprietario, blindado, garantia de fabrica e adaptado PcD.
--
-- O cliente pergunta ("tem manual e chave reserva?") e a Julia nao tinha como
-- responder: a consulta api_cars nao passava esses campos. Agora passam, mas so
-- quando a loja marcou (true) -- desmarcado e "nao informado", nunca "nao tem",
-- e assim a lista de carros nao cresce a toa.

do $$
declare d text;
begin
  d := pg_get_functiondef('public.api_cars(uuid,text,text,boolean)'::regprocedure);
  if position('chave_reserva' in d) = 0 then
    d := replace(d, $x$|| jsonb_build_object('tipo_veiculo', c.tipo_veiculo)$x$,
      $x$|| jsonb_build_object('tipo_veiculo', c.tipo_veiculo)
      -- 17/12: procedencia marcada pela loja que a Julia usa como argumento (so quando marcada).
      || jsonb_strip_nulls(jsonb_build_object(
           'chave_reserva', case when c.chave_reserva then true end,
           'manual_proprietario', case when c.manual_proprietario then true end,
           'blindado', case when c.blindado then true end,
           'garantia_fabrica', case when c.wm_garantia_fabrica then true end,
           'adaptado_pcd', case when c.wm_adaptado_pcd then true end))$x$);
    if position('chave_reserva' in d) = 0 then
      raise exception 'api_cars mudou: nao achei o ponto do tipo_veiculo';
    end if;
    execute d;
  end if;
end $$;
