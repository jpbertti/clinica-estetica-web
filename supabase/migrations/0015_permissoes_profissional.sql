-- 0015_permissoes_profissional.sql
-- Permissões por profissional POR CLÍNICA (vínculo profissional_clinicas).
-- Mapa JSONB de flags: { caixa, clientes, vender_produtos, lista_espera }.
-- Vazio/ausente = sem a permissão (admin concede explicitamente). Admins da
-- clínica têm tudo por padrão (papel='admin'), independente deste mapa.

ALTER TABLE public.profissional_clinicas
    ADD COLUMN IF NOT EXISTS permissoes JSONB NOT NULL DEFAULT '{}'::jsonb;

-- RLS já existente cobre o acesso:
--  - "PC: admin da clínica gerencia" (FOR ALL) → admin grava as permissões.
--  - "PC: ver próprio vínculo" (SELECT) → profissional lê as próprias permissões.
