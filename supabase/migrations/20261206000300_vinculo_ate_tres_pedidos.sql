-- Pedido de vínculo: a clínica pode pedir até 3 vezes (decisão de 06/12/2026).
-- Antes, uma recusa já travava novos pedidos por 30 dias. Agora a trava só
-- vem com 3 recusas nos últimos 30 dias, e a mensagem diz a partir de quando
-- a clínica pode pedir de novo.
CREATE OR REPLACE FUNCTION public.solicitar_vinculo_cliente(p_clinica UUID, p_cliente UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id     UUID;
    v_nome   TEXT;
    v_recusas     INT;
    v_mais_antiga TIMESTAMPTZ;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para pedir vínculo nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.perfis
                    WHERE id = p_cliente AND tipo = 'cliente' AND ativo) THEN
        RAISE EXCEPTION 'Só é possível adicionar clientes.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.clinica_clientes
                WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Esta pessoa já é cliente da clínica.';
    END IF;

    SELECT id INTO v_id FROM public.clinica_cliente_pedidos
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'pendente';
    IF FOUND THEN
        RETURN v_id;
    END IF;

    -- Sem insistência: até 3 pedidos. Com 3 recusas nos últimos 30 dias, só
    -- pede de novo quando a mais antiga delas fizer 30 dias.
    SELECT count(*), min(respondido_em) INTO v_recusas, v_mais_antiga
      FROM public.clinica_cliente_pedidos
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'recusado'
       AND respondido_em > now() - interval '30 days';
    IF v_recusas >= 3 THEN
        RAISE EXCEPTION 'A cliente recusou 3 pedidos desta clínica. Você pode pedir de novo a partir de %.',
            to_char((v_mais_antiga + interval '30 days') AT TIME ZONE 'America/Sao_Paulo', 'DD/MM');
    END IF;

    -- Limite por clínica, contra varredura da base.
    IF (SELECT count(*) FROM public.clinica_cliente_pedidos
         WHERE clinica_id = p_clinica AND criado_em > now() - interval '1 day') >= 30 THEN
        RAISE EXCEPTION 'Limite de pedidos de vínculo por dia atingido. Tente amanhã.';
    END IF;

    INSERT INTO public.clinica_cliente_pedidos (clinica_id, cliente_id, solicitado_por)
    VALUES (p_clinica, p_cliente, auth.uid())
    RETURNING id INTO v_id;

    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    INSERT INTO public.notificacoes (user_id, remetente_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (p_cliente, auth.uid(), p_clinica,
            'Pedido de ' || COALESCE(v_nome, 'uma clínica'),
            COALESCE(v_nome, 'Uma clínica') || ' quer adicionar você como cliente. '
                || 'Se aceitar, a equipe poderá ver seu contato e agendar seus atendimentos.',
            'vinculo_clinica',
            jsonb_build_object('convite_id', v_id));

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) TO authenticated, service_role;
