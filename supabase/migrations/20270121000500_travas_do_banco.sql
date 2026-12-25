-- ============================================================================
-- Auditoria de dezembro: P-15, P-27, P-28 e P-30 (travas que valem em qualquer caminho)
-- ----------------------------------------------------------------------------
-- P-15  Clínica não se apaga: 67 tabelas iam junto, em cascata. Desativar já é o
--       caminho do app (coluna `ativo`).
-- P-27  Profissional só recebe serviço, pacote e horário da clínica em que está.
-- P-28  Visitante (anon) perde o direito de gravar: nenhuma tela usa.
-- P-30  Emitir nota fiscal pede a permissão "financeiro".
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('clinica.nao_apaga', 'A clínica não pode ser apagada, porque levaria junto agenda, prontuários e financeiro. Desative a clínica.'),
    ('equipe.fora_da_clinica', 'Essa pessoa não faz parte da equipe desta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ---------------------------------------------------------------------------
-- P-15. Clínica não se apaga
-- ---------------------------------------------------------------------------
-- Para apagar de propósito (pedido legal, com a cópia de segurança feita), só pelo
-- SQL Editor e nomeando a clínica, na mesma transação:
--   SET LOCAL lembre.apagar_clinica = '<id da clínica>';
CREATE OR REPLACE FUNCTION public.fn_clinica_nao_apaga()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated', 'service_role')
       AND current_setting('lembre.apagar_clinica', true) = OLD.id::text THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '%', public.msg('clinica.nao_apaga') USING ERRCODE = 'restrict_violation';
END;
$$;
REVOKE ALL ON FUNCTION public.fn_clinica_nao_apaga() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_clinica_nao_apaga ON public.clinicas;
CREATE TRIGGER zz_clinica_nao_apaga BEFORE DELETE ON public.clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_clinica_nao_apaga();

-- ---------------------------------------------------------------------------
-- P-27. Vínculo só com a própria clínica
-- ---------------------------------------------------------------------------
-- Confere o vínculo, mesmo inativo: a edição de quem está de licença continua valendo.
CREATE OR REPLACE FUNCTION public.fn_profissional_da_clinica()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clinica UUID;
BEGIN
    IF TG_TABLE_NAME = 'profissional_servicos' THEN
        SELECT s.clinica_id INTO v_clinica FROM public.servicos s WHERE s.id = NEW.servico_id;
    ELSIF TG_TABLE_NAME = 'profissional_pacotes' THEN
        SELECT p.clinica_id INTO v_clinica FROM public.pacotes_templates p WHERE p.id = NEW.pacote_id;
    ELSE
        v_clinica := NEW.clinica_id;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.profissional_id = NEW.profissional_id AND pc.clinica_id = v_clinica) THEN
        RAISE EXCEPTION '%', public.msg('equipe.fora_da_clinica') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_profissional_da_clinica() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['profissional_servicos', 'profissional_pacotes',
                             'horarios_trabalho_profissional', 'horarios_almoco_profissional'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_profissional_da_clinica ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_profissional_da_clinica BEFORE INSERT OR UPDATE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_profissional_da_clinica()', t);
    END LOOP;
END $$;

-- Quem criou o modelo de termo não o leva para uma clínica em que não trabalha,
-- nem continua mexendo nele depois de sair.
ALTER POLICY "TermosModelo: atualizar" ON public.termos_modelo
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id)
           OR (criado_por = auth.uid() AND public.is_clinic_member(clinica_id)))
    WITH CHECK (public.is_super_admin() OR public.is_clinic_admin(clinica_id)
           OR (criado_por = auth.uid() AND public.is_clinic_member(clinica_id)));
ALTER POLICY "TermosModelo: excluir" ON public.termos_modelo
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id)
           OR (criado_por = auth.uid() AND public.is_clinic_member(clinica_id)));

-- ---------------------------------------------------------------------------
-- P-28. Visitante só lê
-- ---------------------------------------------------------------------------
-- As três regras de gravação que valiam para "public" já exigiam a pessoa logada.
ALTER POLICY "Perfis: inserir" ON public.perfis TO authenticated;
ALTER POLICY "Pcontr: cliente contrata" ON public.pacotes_contratados TO authenticated;
ALTER POLICY "Ag: cliente cria os seus" ON public.agendamentos TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
-- E as tabelas novas também nascem assim.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

-- ---------------------------------------------------------------------------
-- P-30. Nota fiscal pede "financeiro" (o admin sempre tem)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "NFSe_notas: membro cria" ON public.nfse_notas;
DROP POLICY IF EXISTS "NFSe_notas: financeiro cria" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: financeiro cria" ON public.nfse_notas
    FOR INSERT TO authenticated WITH CHECK (public.has_permissao(clinica_id, 'financeiro'));
