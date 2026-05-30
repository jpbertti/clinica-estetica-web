-- 0001_add_codigo_barras_produtos.sql
-- Exemplo de migration incremental (já incluída no baseline; aqui como modelo
-- do fluxo novo). Idempotente.

alter table public.produtos
    add column if not exists codigo_barras text;
