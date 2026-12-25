-- ============================================================================
-- Auditoria de dezembro, P-29: recurso do plano por código, e não pelo texto da vitrine
-- ----------------------------------------------------------------------------
-- `recursos` continua sendo o texto mostrado no cartão do plano. Quem libera função é
-- `recursos_codigos`. Código que não está no plano é recusado, e clínica sem plano também.
-- Códigos: nfe, pacotes_produtos, promocoes_destaque, relatorios_avancados,
--          multi_clinica, api_integracoes.
-- ============================================================================
ALTER TABLE public.planos_assinatura ADD COLUMN IF NOT EXISTS recursos_codigos TEXT[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.planos_assinatura.recursos IS 'Texto da vitrine. Não libera nada: ver recursos_codigos.';
COMMENT ON COLUMN public.planos_assinatura.recursos_codigos IS 'O que o plano libera, por código (fn_clinic_has_feature).';

ALTER TABLE public.planos_assinatura DROP CONSTRAINT IF EXISTS planos_recursos_codigos_validos;
ALTER TABLE public.planos_assinatura ADD CONSTRAINT planos_recursos_codigos_validos CHECK (
    recursos_codigos <@ ARRAY['nfe', 'pacotes_produtos', 'promocoes_destaque', 'relatorios_avancados',
                              'multi_clinica', 'api_integracoes']);

-- Cada plano começa liberando o mesmo que o texto dele libera hoje.
WITH palavras (codigo, trecho) AS (VALUES
    ('nfe', 'nf-e'), ('nfe', 'nfe'), ('nfe', 'nota fiscal'),
    ('pacotes_produtos', 'pacotes'), ('pacotes_produtos', 'tudo do pro'),
    ('promocoes_destaque', 'promocoes'), ('promocoes_destaque', 'tudo do pro'),
    ('relatorios_avancados', 'relatorios avancados'), ('relatorios_avancados', 'relatorios completos'),
    ('relatorios_avancados', 'tudo do pro'),
    ('multi_clinica', 'multi-clinica'), ('multi_clinica', 'multi clinica'),
    ('api_integracoes', 'api')
), achados AS (
    SELECT pa.id, array_agg(DISTINCT w.codigo ORDER BY w.codigo) AS codigos
      FROM public.planos_assinatura pa
      JOIN LATERAL jsonb_array_elements_text(
               CASE WHEN jsonb_typeof(pa.recursos) = 'array' THEN pa.recursos ELSE '[]'::jsonb END) AS r(texto) ON true
      JOIN palavras w ON public.fn_norm_token(r.texto) LIKE '%' || w.trecho || '%'
                      OR public.fn_norm_token(r.texto) LIKE '%acesso a todos os recursos%'
     GROUP BY pa.id
)
UPDATE public.planos_assinatura pa SET recursos_codigos = a.codigos
  FROM achados a WHERE a.id = pa.id AND pa.recursos_codigos = '{}';

-- Plano sem nenhum texto liberava tudo no banco. Quem já assina um assim não perde nada.
UPDATE public.planos_assinatura pa
   SET recursos_codigos = ARRAY['nfe', 'pacotes_produtos', 'promocoes_destaque', 'relatorios_avancados',
                                'multi_clinica', 'api_integracoes']
 WHERE COALESCE(pa.recursos, '[]'::jsonb) = '[]'::jsonb AND pa.recursos_codigos = '{}'
   AND EXISTS (SELECT 1 FROM public.assinaturas_clinicas ac WHERE ac.plano_id = pa.id);

CREATE OR REPLACE FUNCTION public.fn_clinic_has_feature(p_clinica UUID, p_feature TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.assinaturas_clinicas ac
          JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
         WHERE ac.clinica_id = p_clinica AND p_feature = ANY (pa.recursos_codigos));
$$;
