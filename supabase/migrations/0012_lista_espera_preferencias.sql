-- migration_lista_espera_preferencias.sql
-- Preferências estruturadas na lista de espera:
--   • dias_semana: dias preferidos (0=Dom … 6=Sáb).
--   • hora_inicio / hora_fim: intervalo de horário preferido.
-- O campo livre `preferencia` continua existindo (observação adicional).
-- Idempotente.

ALTER TABLE public.lista_espera
  ADD COLUMN IF NOT EXISTS dias_semana SMALLINT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hora_inicio TIME,
  ADD COLUMN IF NOT EXISTS hora_fim    TIME;
