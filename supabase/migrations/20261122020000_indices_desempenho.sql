-- Índices para as consultas mais frequentes do app (item 17 de desempenho).
-- Cada um cobre um filtro + ordenação que hoje varre a tabela da clínica inteira.

-- Agenda e painel: agendamentos da clínica num dia/mês.
CREATE INDEX IF NOT EXISTS idx_ag_clinica_dt
    ON public.agendamentos (clinica_id, data_hora);
-- Relatórios e comissões: pagos da clínica por data de pagamento.
CREATE INDEX IF NOT EXISTS idx_ag_clinica_pagamento
    ON public.agendamentos (clinica_id, data_pagamento) WHERE pago = true;
-- Coberto pelo idx_ag_clinica_dt (mesma primeira coluna): só custava escrita.
DROP INDEX IF EXISTS public.idx_ag_clinica;

-- Notificações do usuário, mais recentes primeiro.
CREATE INDEX IF NOT EXISTS idx_notif_user_data
    ON public.notificacoes (user_id, data_criacao DESC);

-- Histórico de caixas da clínica, mais recentes primeiro.
CREATE INDEX IF NOT EXISTS idx_caixas_clinica_aberto
    ON public.caixas (clinica_id, aberto_em DESC);

-- Avaliações do período no painel.
CREATE INDEX IF NOT EXISTS idx_avaliacoes_clinica_criado
    ON public.avaliacoes (clinica_id, criado_em DESC);

-- Vendas de produto do período (contas por categoria e data de pagamento).
CREATE INDEX IF NOT EXISTS idx_contas_clinica_cat_pagamento
    ON public.contas (clinica_id, categoria, data_pagamento);

-- Extrato de pontos da cliente (busca só por cliente, sem clínica).
CREATE INDEX IF NOT EXISTS idx_fid_trans_cliente_data
    ON public.fidelidade_transacoes (cliente_id, criado_em DESC);

-- Duplicado: a restrição UNIQUE perfis_email_key já cria o mesmo índice.
DROP INDEX IF EXISTS public.idx_perfis_email;
