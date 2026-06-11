-- ============================================================================
-- RESET TOTAL DO BANCO   ⚠️⚠️  DESTRUTIVO E IRREVERSÍVEL  ⚠️⚠️
-- ----------------------------------------------------------------------------
-- Apaga COMPLETAMENTE o banco: todas as tabelas, funções, views, policies e
-- DADOS do schema `public` (clínicas, perfis, agendamentos, pagamentos, etc.)
-- e TODOS os usuários de autenticação (auth.users — você perde os logins).
--
-- Diferente do bloco "LIMPEZA TOTAL" do estrutura_completa.sql, que só dropa as
-- ~29 tabelas originais (deixa as novas) e cujo SEED recria as clínicas demo.
-- Aqui dropamos o schema `public` inteiro, então NADA sobra.
--
-- COMO USAR (Supabase → SQL Editor):
--   1. Rode este arquivo  → banco fica vazio.
--   2. Rode database/estrutura_completa.sql  → recria o schema do zero.
--      (o estrutura_completa traz um SEED com 2 clínicas demo + planos; se quiser
--       um banco realmente sem nenhuma clínica, apague-as depois ou peça a versão
--       sem seed.)
--   3. Faça signup do super_admin/clínica novamente pelo app.
-- ============================================================================

-- 1. Dropa TUDO do schema public (tabelas, funções, tipos, triggers...).
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

-- 2. Restaura as permissões padrão do Supabase no schema public.
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;

-- 3. Extensão usada pelo schema (crypt/gen_salt no cadastro de usuários).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 4. Remove TODOS os usuários de autenticação (cascata p/ identities/sessions).
DELETE FROM auth.users;

-- Pronto. Banco vazio. Agora rode database/estrutura_completa.sql.
