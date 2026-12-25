-- ============================================================================
-- Auditoria de dezembro, P-20: consultas amplas mais rápidas
-- ----------------------------------------------------------------------------
-- As regras de leitura chamavam is_clinic_member(clinica_id) em cada linha. Agora a
-- lista de clínicas da pessoa é montada uma vez por consulta. Quem vê o quê não muda:
-- as funções abaixo usam as mesmas condições de is_clinic_member, is_clinic_admin e
-- has_permissao (vínculo e perfil ativos, duas etapas em dia).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.minhas_clinicas(p_so_admin BOOLEAN DEFAULT false)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT pc.clinica_id
      FROM public.profissional_clinicas pc
      JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
     WHERE pc.profissional_id = auth.uid()
       AND pc.ativo
       AND (NOT p_so_admin OR pc.papel = 'admin')
       AND public.mfa_ok();
$$;

-- O admin da clínica tem todas as permissões dela, como em has_permissao.
CREATE OR REPLACE FUNCTION public.minhas_clinicas_com(p_perm TEXT)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT pc.clinica_id
      FROM public.profissional_clinicas pc
      JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
     WHERE pc.profissional_id = auth.uid()
       AND pc.ativo
       AND (pc.papel = 'admin' OR COALESCE((pc.permissoes ->> p_perm)::boolean, false))
       AND public.mfa_ok();
$$;

REVOKE ALL ON FUNCTION public.minhas_clinicas(BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.minhas_clinicas_com(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_clinicas(BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.minhas_clinicas_com(TEXT) TO authenticated, service_role;

-- ---------- Regras de leitura das tabelas que mais crescem ----------
ALTER POLICY "Ag: cliente vê os seus" ON public.agendamentos USING ((SELECT auth.uid()) = cliente_id);
ALTER POLICY "Ag: profissional vê os seus" ON public.agendamentos USING ((SELECT auth.uid()) = profissional_id);
ALTER POLICY "Ag: membro da clínica vê" ON public.agendamentos
    USING (clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));

ALTER POLICY "Conta: leitura" ON public.contas
    USING (clinica_id IN (SELECT public.minhas_clinicas(true))
           OR (SELECT public.is_super_admin())
           OR (SELECT auth.uid()) = profissional_id
           OR ((NOT despesa OR caixa_id IS NOT NULL) AND clinica_id IN (SELECT public.minhas_clinicas_com('caixa')))
           OR (despesa AND clinica_id IN (SELECT public.minhas_clinicas_com('financeiro'))));

ALTER POLICY "Venda: cliente vê suas" ON public.vendas_produtos
    USING ((SELECT auth.uid()) = cliente_id OR clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "pgtx: dono ou membro lê" ON public.pagamentos_transacoes
    USING ((SELECT auth.uid()) = cliente_id OR clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Pcontr: cliente vê os seus" ON public.pacotes_contratados USING ((SELECT auth.uid()) = cliente_id);
ALTER POLICY "Pcontr: membro da clínica vê" ON public.pacotes_contratados
    USING (clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Dash: membro lê" ON public.dashboard_atividades
    USING (clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Vínculo: equipe e a própria cliente leem" ON public.clinica_clientes
    USING (cliente_id = (SELECT auth.uid()) OR clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Hist: membro lê" ON public.historico_estoque
    USING (clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Fid trans: leitura" ON public.fidelidade_transacoes
    USING ((SELECT auth.uid()) = cliente_id OR clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Av: participantes leem" ON public.avaliacoes
    USING (cliente_id = (SELECT auth.uid()) OR profissional_id = (SELECT auth.uid())
           OR clinica_id IN (SELECT public.minhas_clinicas()) OR (SELECT public.is_super_admin()));
ALTER POLICY "Notif: ver próprias" ON public.notificacoes USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Perfis: ver próprio" ON public.perfis USING ((SELECT auth.uid()) = id);
ALTER POLICY "Perfis: super_admin tudo" ON public.perfis USING ((SELECT public.is_super_admin()));
ALTER POLICY "Perfis: admin vê membros e clientes da clínica" ON public.perfis
    USING (EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.profissional_id = perfis.id AND pc.clinica_id IN (SELECT public.minhas_clinicas()))
        OR EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.cliente_id = perfis.id AND cc.clinica_id IN (SELECT public.minhas_clinicas())));

-- ---------- Índices das relações usadas em filtro, junção ou exclusão em cascata ----------
-- De fora, de propósito: colunas de autoria (criado_por, invalidado_por...), que nenhuma
-- consulta filtra. Índice que ninguém lê só deixa a gravação mais lenta.
CREATE INDEX IF NOT EXISTS idx_fk_agendamentos_caixa_id ON public.agendamentos (caixa_id) WHERE caixa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_agendamentos_servico_id ON public.agendamentos (servico_id);
CREATE INDEX IF NOT EXISTS idx_fk_aniversarios_envios_cliente_id ON public.aniversarios_envios (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_aniversarios_envios_cupom_id ON public.aniversarios_envios (cupom_id) WHERE cupom_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_asaas_webhook_eventos_clinica_id ON public.asaas_webhook_eventos (clinica_id) WHERE clinica_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_assinaturas_clinicas_cupom_id ON public.assinaturas_clinicas (cupom_id) WHERE cupom_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_assinaturas_clinicas_plano_id ON public.assinaturas_clinicas (plano_id);
CREATE INDEX IF NOT EXISTS idx_fk_assinaturas_trocas_plano_id ON public.assinaturas_trocas (plano_id);
CREATE INDEX IF NOT EXISTS idx_fk_avaliacoes_cliente_id ON public.avaliacoes (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_avaliacoes_profissional_id ON public.avaliacoes (profissional_id);
CREATE INDEX IF NOT EXISTS idx_fk_avaliacoes_convites_cliente_id ON public.avaliacoes_convites (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_avaliacoes_convites_clinica_id ON public.avaliacoes_convites (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_bloqueios_agenda_profissional_id ON public.bloqueios_agenda (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cobranca_avulsa_itens_clinica_id ON public.cobranca_avulsa_itens (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_cobranca_avulsa_itens_produto_id ON public.cobranca_avulsa_itens (produto_id) WHERE produto_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cobranca_avulsa_itens_venda_id ON public.cobranca_avulsa_itens (venda_id) WHERE venda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cobrancas_avulsas_profissional_id ON public.cobrancas_avulsas (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cobrancas_avulsas_transacao_id ON public.cobrancas_avulsas (transacao_id) WHERE transacao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_comissoes_fechamentos_conta_id ON public.comissoes_fechamentos (conta_id) WHERE conta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_comissoes_fechamentos_profissional_id ON public.comissoes_fechamentos (profissional_id);
CREATE INDEX IF NOT EXISTS idx_fk_contas_cliente_id ON public.contas (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_contas_profissional_id ON public.contas (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cupons_aplicacoes_cupom_id ON public.cupons_aplicacoes (cupom_id) WHERE cupom_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cupons_clinica_cliente_id ON public.cupons_clinica (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_cupons_clinica_usos_cliente_id ON public.cupons_clinica_usos (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_cupons_clinica_usos_clinica_id ON public.cupons_clinica_usos (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_evolucao_adendos_clinica_id ON public.evolucao_adendos (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_evolucao_produtos_insumo_id ON public.evolucao_produtos (insumo_id) WHERE insumo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_evolucao_produtos_lote_id ON public.evolucao_produtos (lote_id) WHERE lote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_evolucoes_cliente_id ON public.evolucoes (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_evolucoes_profissional_id ON public.evolucoes (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_evolucoes_servico_id ON public.evolucoes (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_faltas_liberacoes_cliente_id ON public.faltas_liberacoes (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_faltas_ocorrencias_cliente_id ON public.faltas_ocorrencias (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_faltas_ocorrencias_conta_id ON public.faltas_ocorrencias (conta_id) WHERE conta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fichas_anamnese_cliente_id ON public.fichas_anamnese (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_fichas_anamnese_modelo_id ON public.fichas_anamnese (modelo_id) WHERE modelo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fichas_anamnese_profissional_id ON public.fichas_anamnese (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fichas_anamnese_versoes_clinica_id ON public.fichas_anamnese_versoes (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_fidelidade_recompensas_produto_id ON public.fidelidade_recompensas (produto_id) WHERE produto_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fidelidade_recompensas_servico_id ON public.fidelidade_recompensas (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fidelidade_transacoes_agendamento_id ON public.fidelidade_transacoes (agendamento_id) WHERE agendamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fidelidade_transacoes_recompensa_id ON public.fidelidade_transacoes (recompensa_id) WHERE recompensa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_fotos_sessoes_cliente_id ON public.fotos_sessoes (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_fotos_sessoes_profissional_id ON public.fotos_sessoes (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_historico_estoque_clinica_id ON public.historico_estoque (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_historico_estoque_produto_id ON public.historico_estoque (produto_id);
CREATE INDEX IF NOT EXISTS idx_fk_horarios_almoco_profissional_clinica_id ON public.horarios_almoco_profissional (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_horarios_trabalho_profissional_clinica_id ON public.horarios_trabalho_profissional (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_insumo_lotes_clinica_id ON public.insumo_lotes (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_insumo_movimentos_lote_id ON public.insumo_movimentos (lote_id);
CREATE INDEX IF NOT EXISTS idx_fk_lista_espera_cliente_id ON public.lista_espera (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_lista_espera_profissional_id ON public.lista_espera (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_lista_espera_servico_id ON public.lista_espera (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_nfse_notas_cliente_id ON public.nfse_notas (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_nfse_notas_venda_produto_id ON public.nfse_notas (venda_produto_id) WHERE venda_produto_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_notificacoes_clinica_id ON public.notificacoes (clinica_id) WHERE clinica_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamento_itens_clinica_id ON public.orcamento_itens (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_orcamento_itens_pacote_id ON public.orcamento_itens (pacote_id) WHERE pacote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamento_itens_produto_id ON public.orcamento_itens (produto_id) WHERE produto_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamento_itens_servico_id ON public.orcamento_itens (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamento_itens_venda_id ON public.orcamento_itens (venda_id) WHERE venda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamentos_pacote_contratado_id ON public.orcamentos (pacote_contratado_id) WHERE pacote_contratado_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orcamentos_profissional_id ON public.orcamentos (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orientacoes_enviadas_modelo_id ON public.orientacoes_enviadas (modelo_id) WHERE modelo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orientacoes_enviadas_profissional_id ON public.orientacoes_enviadas (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_orientacoes_modelo_servicos_clinica_id ON public.orientacoes_modelo_servicos (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_pacote_servicos_servico_id ON public.pacote_servicos (servico_id);
CREATE INDEX IF NOT EXISTS idx_fk_pacotes_contratados_profissional_id ON public.pacotes_contratados (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_pacotes_contratados_template_id ON public.pacotes_contratados (template_id) WHERE template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_pagamentos_transacoes_clinica_id ON public.pagamentos_transacoes (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_profissional_pacotes_pacote_id ON public.profissional_pacotes (pacote_id);
CREATE INDEX IF NOT EXISTS idx_fk_profissional_servicos_servico_id ON public.profissional_servicos (servico_id);
CREATE INDEX IF NOT EXISTS idx_fk_promocoes_pacote_id ON public.promocoes (pacote_id) WHERE pacote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_promocoes_servico_id ON public.promocoes (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_retornos_contatos_cliente_id ON public.retornos_contatos (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_retornos_contatos_servico_id ON public.retornos_contatos (servico_id) WHERE servico_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_retornos_dispensados_agendamento_id ON public.retornos_dispensados (agendamento_id);
CREATE INDEX IF NOT EXISTS idx_fk_retornos_dispensados_cliente_id ON public.retornos_dispensados (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_servico_insumos_clinica_id ON public.servico_insumos (clinica_id);
CREATE INDEX IF NOT EXISTS idx_fk_servico_insumos_insumo_id ON public.servico_insumos (insumo_id);
CREATE INDEX IF NOT EXISTS idx_fk_termos_assinados_cliente_id ON public.termos_assinados (cliente_id);
CREATE INDEX IF NOT EXISTS idx_fk_termos_assinados_modelo_id ON public.termos_assinados (modelo_id) WHERE modelo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_termos_assinados_profissional_id ON public.termos_assinados (profissional_id) WHERE profissional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_vendas_produtos_caixa_id ON public.vendas_produtos (caixa_id) WHERE caixa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_vendas_produtos_cliente_id ON public.vendas_produtos (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fk_vendas_produtos_produto_id ON public.vendas_produtos (produto_id);
CREATE INDEX IF NOT EXISTS idx_fk_vendas_produtos_profissional_id ON public.vendas_produtos (profissional_id) WHERE profissional_id IS NOT NULL;
