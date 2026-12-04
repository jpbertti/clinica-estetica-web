-- ============================================================================
-- Dinheiro, fase 1, item 1.8 (Banca 28/11, usuário confuso 4): um caixa aberto
-- por clínica
-- ----------------------------------------------------------------------------
-- Abrir o caixa em duas abas, ou dois admins ao mesmo tempo, deixava dois caixas
-- abertos na mesma clínica: o índice (clinica_id, status) não era único e o app
-- não conferia antes de gravar. Os pagamentos se dividiam entre os dois e o
-- fechamento de cada um saía errado.
--
-- Correção: índice único parcial (clinica_id) WHERE status = 'aberto'. Vale
-- para abrir e para reabrir um caixa fechado. Antes de criar o índice, se uma
-- clínica já tiver mais de um caixa aberto, os mais antigos são fechados com
-- uma observação (o mais recente continua aberto).
--
-- Teste: supabase/tests/dinheiro_fase1_caixa_unico.sql
-- ============================================================================

UPDATE public.caixas c
   SET status = 'fechado',
       fechado_em = COALESCE(c.fechado_em, now()),
       observacoes = concat_ws(E'\n', NULLIF(c.observacoes, ''),
                               'Fechado automaticamente em 04/12/2026: havia outro caixa aberto na clínica.')
 WHERE c.status = 'aberto'
   AND EXISTS (SELECT 1 FROM public.caixas o
                WHERE o.clinica_id = c.clinica_id AND o.status = 'aberto'
                  AND (o.aberto_em, o.id) > (c.aberto_em, c.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_caixas_um_aberto_por_clinica
    ON public.caixas(clinica_id) WHERE status = 'aberto';
