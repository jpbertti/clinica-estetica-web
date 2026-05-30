-- ============================================================================
-- MIGRATION — RLS de notificações (marcar como lida)
-- ----------------------------------------------------------------------------
-- Sintoma: "Marcar todas como lidas" (e marcar individual) não persiste — ao
-- atualizar a tela, as notificações voltam como não lidas.
--
-- Causa: a policy de UPDATE tinha apenas USING, sem WITH CHECK explícito.
-- Recriamos as policies com WITH CHECK para garantir que o usuário atualize
-- (marque como lida) as PRÓPRIAS notificações de forma confiável.
--
-- Idempotente: pode rodar várias vezes. Rode no SQL Editor do Supabase.
-- ============================================================================

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

-- SELECT: usuário vê as próprias notificações.
DROP POLICY IF EXISTS "Notif: ver próprias" ON public.notificacoes;
CREATE POLICY "Notif: ver próprias" ON public.notificacoes
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- UPDATE: usuário marca como lida as próprias (USING + WITH CHECK).
DROP POLICY IF EXISTS "Notif: atualizar próprias" ON public.notificacoes;
CREATE POLICY "Notif: atualizar próprias" ON public.notificacoes
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- INSERT: o sistema (triggers/RPC) insere para qualquer destinatário.
DROP POLICY IF EXISTS "Notif: sistema insere" ON public.notificacoes;
CREATE POLICY "Notif: sistema insere" ON public.notificacoes
    FOR INSERT WITH CHECK (true);
