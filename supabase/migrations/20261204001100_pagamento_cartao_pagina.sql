-- ============================================================================
-- Fase 2, item 2.14 (Avaliação geral, H12): cartão pela página do Asaas
-- ----------------------------------------------------------------------------
-- O checkout pedia número, validade e CVV no app e os mandava para a Edge
-- Function process-payment. Agora ela só cria a cobrança e o app manda a
-- pessoa para a página de pagamento do Asaas, onde o cartão é digitado.
--
--   - link_pagamento: endereço dessa página, para mostrar de novo se a pessoa
--     voltar ao checkout;
--   - um cartão pendente por agendamento, como o Pix (item 1.6): clique duplo
--     ou duas abas não criam duas cobranças. Se um agendamento já tiver mais
--     de um cartão pendente, só o mais novo continua pendente.
--
-- Teste: supabase/tests/pagamento_cartao_pagina.sql
-- ============================================================================

ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS link_pagamento TEXT;

ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pagamentos_transacoes_link_pagamento_tamanho;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pagamentos_transacoes_link_pagamento_tamanho
    CHECK (link_pagamento IS NULL OR char_length(link_pagamento) <= 2000);

UPDATE public.pagamentos_transacoes t
   SET status = 'falhou',
       mensagem = concat_ws(E'\n', NULLIF(t.mensagem, ''),
                            'Cartão substituído pela página de pagamento (04/12/2026).')
 WHERE t.status = 'pendente'
   AND t.metodo = 'cartao_credito'
   AND t.agendamento_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.pagamentos_transacoes o
                WHERE o.agendamento_id = t.agendamento_id
                  AND o.status = 'pendente' AND o.metodo = 'cartao_credito'
                  AND (o.criado_em, o.id) > (t.criado_em, t.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_um_cartao_pendente
    ON public.pagamentos_transacoes(agendamento_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND agendamento_id IS NOT NULL;
