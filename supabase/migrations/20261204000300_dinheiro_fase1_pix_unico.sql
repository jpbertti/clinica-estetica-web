-- ============================================================================
-- Dinheiro, fase 1, item 1.6 (Banca 28/11, C1): Pix sem duplicar
-- ----------------------------------------------------------------------------
-- Cada clique em "Pagar" criava um Pix novo para o mesmo agendamento. O cliente
-- podia pagar dois e a clínica tinha de devolver um.
--
-- Correção:
--   - process-payment devolve o Pix pendente que ainda vale (mesmo tipo e
--     valor, criado hoje) e cancela no Asaas o que não serve mais;
--   - índice único parcial: um Pix pendente por agendamento. Segura também
--     dois pedidos ao mesmo tempo (clique duplo, duas abas).
--
-- Antes do índice, se um agendamento já tiver mais de um Pix pendente, os mais
-- antigos ficam como 'falhou' com uma observação. Se algum deles for pago mesmo
-- assim, o webhook confirma normalmente (fn_pagamento_confirmar aceita
-- qualquer status).
--
-- Teste: supabase/tests/dinheiro_fase1_pix_unico.sql
-- ============================================================================

UPDATE public.pagamentos_transacoes t
   SET status = 'falhou',
       mensagem = concat_ws(E'\n', NULLIF(t.mensagem, ''),
                            'Pix substituído por uma nova cobrança (limpeza de 04/12/2026).')
 WHERE t.status = 'pendente'
   AND t.metodo = 'pix'
   AND t.agendamento_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.pagamentos_transacoes o
                WHERE o.agendamento_id = t.agendamento_id
                  AND o.status = 'pendente' AND o.metodo = 'pix'
                  AND (o.criado_em, o.id) > (t.criado_em, t.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_um_pix_pendente
    ON public.pagamentos_transacoes(agendamento_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND agendamento_id IS NOT NULL;
