-- ============================================================================
-- Fase 2, item 2.11 (Banca 28/11, H9): funções auxiliares fechadas para visitantes
-- ----------------------------------------------------------------------------
-- Toda função nova em public nascia executável por PUBLIC (padrão do Postgres)
-- e por anon (padrão do Supabase). As auxiliares fn_clinic_plan_limits,
-- has_permissao, is_clinic_member e fn_preco_vigente_servico ficavam
-- chamáveis por um visitante: fn_clinic_plan_limits mostrava os limites e os
-- recursos do plano de qualquer clínica.
--
-- Agora as quatro deixam de ser executáveis por PUBLIC e anon. Seguem com
-- authenticated (as policies RLS e os gatilhos as chamam como o usuário
-- logado) e service_role. Nenhuma policy que vale para anon usa essas funções
-- (todas são TO authenticated), e o app não as chama por RPC.
--
-- O padrão para funções novas (ALTER DEFAULT PRIVILEGES ... REVOKE FROM
-- PUBLIC) ficou de fora: no Postgres ele só vale para o banco todo, não por
-- schema, e fecharia também as funções pg_temp dos testes SQL, que rodam como
-- authenticated e anon. As migrations seguem a regra de dar REVOKE/GRANT
-- explícito em cada função nova.
--
-- Teste: supabase/tests/seguranca_privilegios_funcoes.sql
-- ============================================================================

REVOKE ALL ON FUNCTION public.fn_clinic_plan_limits(UUID)       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permissao(UUID, TEXT)         FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_clinic_member(UUID)            FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_preco_vigente_servico(UUID)    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.fn_clinic_plan_limits(UUID)    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permissao(UUID, TEXT)      TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_clinic_member(UUID)         TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_preco_vigente_servico(UUID) TO authenticated, service_role;
