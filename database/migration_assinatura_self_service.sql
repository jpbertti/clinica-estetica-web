-- ===========================================================================
-- migration_assinatura_self_service.sql  (idempotente)
-- ---------------------------------------------------------------------------
-- Self-service da assinatura: CANCELAMENTO no fim do período pago.
--
-- A Edge Function subscription-manage (action 'cancel') cancela a recorrência
-- no Asaas e marca status='cancelada' imediatamente — MAS o acesso (clinicas.ativo)
-- é mantido até o fim do período pago. Para isso, o cron abaixo passa a tratar
-- 'cancelada' com vencimento futuro como acesso liberado; quando o período vence,
-- cai no ELSE (ativo = false).
--
-- Troca de plano (sem proração) não exige mudança de schema: a função apenas
-- atualiza plano_id/ciclo em assinaturas_clinicas; o novo valor vale no Asaas a
-- partir do próximo vencimento.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND trial_ate IS NOT NULL AND trial_ate < now();

    -- 'cancelada' mantém acesso até o fim do período pago; depois cai (ELSE false).
    UPDATE public.clinicas c
       SET ativo = CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END
      FROM public.assinaturas_clinicas a
     WHERE a.clinica_id = c.id
       AND c.ativo <> (CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
