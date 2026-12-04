-- ============================================================================
-- Segurança, fase 1, item 1.1 (Banca 28/11, hacker 1): vínculo de cliente
-- ----------------------------------------------------------------------------
-- O "vínculo" entre clínica e cliente era deduzido dos agendamentos, pacotes e
-- lista de espera. Como a equipe grava essas linhas para qualquer cliente_id,
-- o admin de uma clínica de teste agendava qualquer pessoa da plataforma e
-- passava a ler o e-mail e o telefone dela, além de mandar mensagens em nome
-- da clínica.
--
-- Correção:
-- 1. Tabela clinica_clientes com o vínculo explícito. O app não grava nela.
--    O vínculo nasce:
--      * quando a própria cliente agenda, compra pacote ou entra na lista de
--        espera (origem "proprio");
--      * quando a clínica cadastra a cliente, por cadastrar_cliente_clinica
--        (origem "cadastro_clinica");
--      * quando a cliente aceita o pedido da clínica (origem "convite");
--      * por gravação do servidor (origem "servidor") e, para os dados que já
--        existiam, pela carga inicial (origem "legado").
-- 2. A equipe só agenda, põe na lista de espera ou vende pacote para quem já
--    tem vínculo com a clínica.
-- 3. Pedido de vínculo: solicitar_vinculo_cliente (equipe) gera um aviso para
--    a cliente, que aceita ou recusa por responder_vinculo_clinica.
-- 4. fn_cliente_da_clinica, a policy de perfis da equipe, buscar_clientes
--    (com a coluna nova "vinculado") e listar_clientes_clinica passam a ler o
--    vínculo explícito.
--
-- Teste: supabase/tests/seguranca_fase1_vinculo_cliente.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Vínculo explícito
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinica_clientes (
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id  UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    origem      TEXT NOT NULL
                CHECK (origem IN ('proprio', 'cadastro_clinica', 'convite', 'servidor', 'legado')),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (clinica_id, cliente_id)
);
CREATE INDEX IF NOT EXISTS idx_clinica_clientes_cliente ON public.clinica_clientes(cliente_id);

ALTER TABLE public.clinica_clientes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_clientes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_clientes TO authenticated;
GRANT ALL ON public.clinica_clientes TO service_role;

DROP POLICY IF EXISTS "Vínculo: equipe e a própria cliente leem" ON public.clinica_clientes;
CREATE POLICY "Vínculo: equipe e a própria cliente leem" ON public.clinica_clientes
    FOR SELECT TO authenticated USING (
        cliente_id = auth.uid()
        OR public.is_clinic_member(clinica_id)
        OR public.is_super_admin()
    );

-- Dados que já existiam: quem já tem agendamento, pacote ou lista de espera.
INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
SELECT DISTINCT x.clinica_id, x.cliente_id, 'legado'
  FROM (
      SELECT clinica_id, cliente_id FROM public.agendamentos
      UNION SELECT clinica_id, cliente_id FROM public.pacotes_contratados
      UNION SELECT clinica_id, cliente_id FROM public.lista_espera
  ) x
 WHERE x.clinica_id IS NOT NULL AND x.cliente_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- A própria cliente se vincula (agendar, comprar pacote, lista de espera).
-- Só cria o vínculo de quem está logado, nunca de outra pessoa.
CREATE OR REPLACE FUNCTION public.fn_vincular_a_mim(p_clinica UUID)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    SELECT p_clinica, auth.uid(), 'proprio'
     WHERE p_clinica IS NOT NULL AND auth.uid() IS NOT NULL
    ON CONFLICT DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.fn_vincular_a_mim(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_vincular_a_mim(UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Guarda: a equipe só grava para cliente vinculada
--    (SECURITY INVOKER: fn_requisicao_do_app depende do papel de quem chama)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_cliente_vinculado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.cliente_id IS NULL OR NEW.clinica_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id
       AND NEW.clinica_id IS NOT DISTINCT FROM OLD.clinica_id THEN
        RETURN NEW;
    END IF;

    -- Servidor (Edge Functions, cron, migrations, seed): grava o vínculo.
    IF NOT public.fn_requisicao_do_app() THEN
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (NEW.clinica_id, NEW.cliente_id, 'servidor')
        ON CONFLICT DO NOTHING;
        RETURN NEW;
    END IF;

    -- A própria cliente: agendar ou comprar é o que cria o vínculo.
    IF NEW.cliente_id = auth.uid() THEN
        PERFORM public.fn_vincular_a_mim(NEW.clinica_id);
        RETURN NEW;
    END IF;

    IF public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Equipe: só com vínculo (a policy deixa a equipe ler os da própria clínica).
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = NEW.clinica_id AND cc.cliente_id = NEW.cliente_id) THEN
        RAISE EXCEPTION 'Esta pessoa ainda não é cliente da clínica. Peça a permissão dela antes de agendar.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.agendamentos;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.pacotes_contratados;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.lista_espera;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

-- ----------------------------------------------------------------------------
-- 3. Pedido de vínculo
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinica_cliente_pedidos (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    solicitado_por  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'pendente'
                    CHECK (status IN ('pendente', 'aceito', 'recusado')),
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    respondido_em   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_clinica_cliente_pedido_pendente
    ON public.clinica_cliente_pedidos(clinica_id, cliente_id) WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS idx_clinica_cliente_pedidos_cliente
    ON public.clinica_cliente_pedidos(cliente_id, status);

ALTER TABLE public.clinica_cliente_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_cliente_pedidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_cliente_pedidos TO authenticated;
GRANT ALL ON public.clinica_cliente_pedidos TO service_role;

DROP POLICY IF EXISTS "Pedido de vínculo: equipe e a cliente leem" ON public.clinica_cliente_pedidos;
CREATE POLICY "Pedido de vínculo: equipe e a cliente leem" ON public.clinica_cliente_pedidos
    FOR SELECT TO authenticated USING (
        cliente_id = auth.uid()
        OR public.is_clinic_member(clinica_id)
        OR public.is_super_admin()
    );

-- A equipe pede o vínculo. Devolve o id do pedido (o mesmo, se já houver um
-- pendente). A cliente recebe um aviso no app.
CREATE OR REPLACE FUNCTION public.solicitar_vinculo_cliente(p_clinica UUID, p_cliente UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id     UUID;
    v_nome   TEXT;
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

    -- Sem insistência: depois de uma recusa, só de novo após 30 dias.
    IF EXISTS (SELECT 1 FROM public.clinica_cliente_pedidos
                WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'recusado'
                  AND respondido_em > now() - interval '30 days') THEN
        RAISE EXCEPTION 'A cliente recusou um pedido recente desta clínica.';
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

-- A cliente responde ao pedido. Só a própria cliente, e só pedido pendente.
CREATE OR REPLACE FUNCTION public.responder_vinculo_clinica(p_pedido UUID, p_aceitar BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ped  RECORD;
    v_nome TEXT;
BEGIN
    SELECT * INTO v_ped FROM public.clinica_cliente_pedidos
     WHERE id = p_pedido AND cliente_id = auth.uid() AND status = 'pendente'
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pedido não encontrado ou já respondido.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    UPDATE public.clinica_cliente_pedidos
       SET status = CASE WHEN p_aceitar THEN 'aceito' ELSE 'recusado' END,
           respondido_em = now()
     WHERE id = p_pedido;

    IF p_aceitar THEN
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (v_ped.clinica_id, v_ped.cliente_id, 'convite')
        ON CONFLICT DO NOTHING;
    END IF;

    -- O aviso do pedido sai da lista de não lidas.
    UPDATE public.notificacoes SET is_lida = true
     WHERE user_id = auth.uid() AND tipo = 'vinculo_clinica'
       AND metadata->>'convite_id' = p_pedido::text;

    -- Quem pediu fica sabendo da resposta.
    IF v_ped.solicitado_por IS NOT NULL THEN
        SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = v_ped.cliente_id;
        INSERT INTO public.notificacoes (user_id, remetente_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_ped.solicitado_por, v_ped.cliente_id, v_ped.clinica_id,
                CASE WHEN p_aceitar THEN 'Pedido aceito' ELSE 'Pedido recusado' END,
                COALESCE(v_nome, 'A cliente')
                    || CASE WHEN p_aceitar THEN ' aceitou ser cliente da clínica. Já dá para agendar.'
                            ELSE ' recusou o pedido para ser cliente da clínica.' END,
                'vinculo_clinica_resposta',
                jsonb_build_object('convite_id', p_pedido, 'aceito', p_aceitar));
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.responder_vinculo_clinica(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.responder_vinculo_clinica(UUID, BOOLEAN) TO authenticated, service_role;

-- Pedidos pendentes da cliente logada, com o nome e o logo da clínica.
CREATE OR REPLACE FUNCTION public.meus_pedidos_vinculo()
RETURNS TABLE (id UUID, clinica_id UUID, clinica_nome TEXT, clinica_logo TEXT, criado_em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.clinica_id, c.nome_comercial, c.logo_url, p.criado_em
      FROM public.clinica_cliente_pedidos p
      JOIN public.clinicas c ON c.id = p.clinica_id
     WHERE p.cliente_id = auth.uid() AND p.status = 'pendente'
     ORDER BY p.criado_em DESC;
$$;
REVOKE ALL ON FUNCTION public.meus_pedidos_vinculo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_pedidos_vinculo() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Cadastro de cliente pela clínica já com o vínculo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cadastrar_cliente_clinica(
    p_clinica     UUID,
    p_email       TEXT,
    p_password    TEXT,
    p_nome        TEXT,
    p_telefone    TEXT DEFAULT NULL,
    p_avatar_url  TEXT DEFAULT NULL,
    p_observacoes TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id UUID;
BEGIN
    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        p_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, p_observacoes, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Quem lê o vínculo passa a usar clinica_clientes
-- ----------------------------------------------------------------------------
-- fn_cliente_da_clinica (corpo de 20261127001100: mesmas regras de quem pergunta)
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL
       AND (p_cliente IS NULL
            OR p_cliente = auth.uid()
            OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
            OR public.is_clinic_member(p_clinica)
            OR public.is_super_admin())
       AND EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = p_clinica AND cc.cliente_id = COALESCE(p_cliente, auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- Equipe vê os perfis da equipe e das clientes vinculadas.
DROP POLICY IF EXISTS "Perfis: admin vê membros e clientes da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin vê membros e clientes da clínica" ON public.perfis
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_member(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.clinica_clientes cc
            WHERE cc.cliente_id = public.perfis.id
              AND public.is_clinic_member(cc.clinica_id)
        )
    );

-- buscar_clientes (corpo de 20261127001100) com a coluna "vinculado", para a
-- tela mostrar "Pedir permissão" em vez de deixar agendar.
DROP FUNCTION IF EXISTS public.buscar_clientes(UUID, TEXT);
CREATE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ, vinculado BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super   BOOLEAN := public.is_super_admin();
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo,
           -- Fora da clínica: só o contato que a pessoa digitou.
           CASE WHEN m.vinculo OR v_super OR m.por_email THEN p.email END,
           CASE WHEN m.vinculo OR v_super OR m.por_telefone THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           p.criado_em,
           m.vinculo
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR m.por_email
         OR m.por_telefone
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- listar_clientes_clinica (corpo de 20261122010000): parte do vínculo, para
-- incluir a cliente que a clínica cadastrou e ainda não agendou.
CREATE OR REPLACE FUNCTION public.listar_clientes_clinica(p_clinica UUID)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT, cargo TEXT,
               avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ,
               ultimo_agendamento TIMESTAMPTZ, tem_concluido BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH ag AS (
        SELECT a.cliente_id,
               max(a.data_hora)                 AS ultimo,
               bool_or(a.status = 'concluido')  AS concluido
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id IS NOT NULL
         GROUP BY a.cliente_id
    )
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.cargo, p.avatar_url,
           p.ativo, p.criado_em, ag.ultimo, COALESCE(ag.concluido, false)
      FROM public.clinica_clientes cc
      JOIN public.perfis p ON p.id = cc.cliente_id
      LEFT JOIN ag ON ag.cliente_id = cc.cliente_id
     WHERE cc.clinica_id = p_clinica AND p.tipo = 'cliente'
     ORDER BY p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_clinica(UUID) TO authenticated, service_role;
