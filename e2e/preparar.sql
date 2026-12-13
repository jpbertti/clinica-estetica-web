-- Preparo do E2E (roda depois do seed demo, só no Supabase local do CI).
-- 1. A clínica "bella-estetica" abre todos os dias, das 06h às 23h, e as
--    profissionais dela também: o teste não depende do dia em que o CI roda.
-- 2. Pagamento online ligado com o Asaas falso (e2e/asaas-falso.mjs): chave
--    e token de teste guardados no Vault, como a função payment-config faria.
DO $$
DECLARE c UUID;
BEGIN
    SELECT id INTO c FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;

    INSERT INTO public.horarios_clinica (clinica_id, dia_semana, hora_inicio, hora_fim, fechado)
    SELECT c, d, '06:00', '23:00', false FROM generate_series(0, 6) d
    ON CONFLICT (clinica_id, dia_semana)
    DO UPDATE SET hora_inicio = '06:00', hora_fim = '23:00', fechado = false;

    INSERT INTO public.horarios_trabalho_profissional
        (profissional_id, clinica_id, dia_semana, hora_inicio, hora_fim, fechado)
    SELECT pc.profissional_id, c, d, '06:00', '23:00', false
      FROM public.profissional_clinicas pc, generate_series(0, 6) d
     WHERE pc.clinica_id = c AND pc.papel = 'profissional'
    ON CONFLICT (profissional_id, clinica_id, dia_semana)
    DO UPDATE SET hora_inicio = '06:00', hora_fim = '23:00', fechado = false;

    PERFORM public.pagamento_salvar_segredos(c, 'sandbox', 'chave-asaas-e2e', 'token-webhook-e2e', 'wh_e2e');
    UPDATE public.pagamentos_config
       SET ativo = true, aceita_pix = true, aceita_cartao = true, permite_sinal = false
     WHERE clinica_id = c;
END $$;
