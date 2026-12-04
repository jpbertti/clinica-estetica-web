-- ============================================================================
-- Fase 2, item 2.8 (Avaliação geral, H6): tamanho máximo dos textos
-- ----------------------------------------------------------------------------
-- Nenhum campo de texto tinha limite no banco: um nome ou comentário de
-- megabytes entrava pela API e ia parar nas telas públicas, nas notificações
-- e nos relatórios. O formato do slug já é conferido desde a fase 1
-- (chk_clinicas_slug_formato).
--
-- Cada limite é um CHECK NOT VALID: vale para o que for gravado daqui em
-- diante e não reprova dado antigo. Os limites são folgados, acima do que as
-- telas pedem.
--
-- Teste: supabase/tests/seguranca_tamanho_textos.sql
-- ============================================================================

DO $$
DECLARE
    r RECORD;
    v_nome TEXT;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('perfis',                 'nome_completo',        150),
            ('perfis',                 'telefone',              30),
            ('perfis',                 'cargo',                100),
            ('perfis',                 'observacoes_internas', 5000),
            ('clinicas',               'nome_comercial',       150),
            ('clinicas',               'descricao',           5000),
            ('clinicas',               'endereco',             300),
            ('clinicas',               'cidade',               100),
            ('categorias',             'nome',                 100),
            ('servicos',               'nome',                 150),
            ('servicos',               'descricao',           5000),
            ('produtos',               'nome',                 150),
            ('produtos',               'descricao',           5000),
            ('pacotes_templates',      'titulo',               150),
            ('pacotes_templates',      'descricao',           5000),
            ('promocoes',              'titulo',               150),
            ('promocoes',              'subtitulo',            300),
            ('avaliacoes',             'comentario',          2000),
            ('agendamentos',           'observacoes',         5000),
            ('agendamentos',           'desconto_motivo',      300),
            ('agendamentos',           'convenio_nome',        150),
            ('fidelidade_recompensas', 'titulo',               150),
            ('fidelidade_recompensas', 'descricao',           1000),
            ('cupons',                 'codigo',                40),
            ('notificacoes',           'titulo',               300),
            ('notificacoes',           'mensagem',            5000)
        ) AS t(tabela, coluna, maximo)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = r.tabela
                          AND c.column_name = r.coluna) THEN
            RAISE EXCEPTION 'Sem a coluna %.%.', r.tabela, r.coluna;
        END IF;
        v_nome := format('chk_%s_%s_tamanho', r.tabela, r.coluna);
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.tabela, v_nome);
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (char_length(%I) <= %s) NOT VALID',
                       r.tabela, v_nome, r.coluna, r.maximo);
    END LOOP;
END $$;
