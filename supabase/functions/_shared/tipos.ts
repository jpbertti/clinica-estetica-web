// Tipos comuns das Edge Functions. Só tipos: os testes (vitest) importam sem
// baixar nada, porque `export type` some na compilação.
export type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

/** Linha de `pagamento_segredos`: chave e webhook da clínica, guardados no Vault. */
export type SegredosPagamento = {
  ambiente: string | null;
  ativo: boolean | null;
  chave_api: string | null;
  provedor: string | null;
  webhook_id: string | null;
  webhook_token: string | null;
};

/** Evento que o Asaas manda no webhook. Nada aqui é confiável: a cobrança e a nota são reconsultadas. */
export type EventoAsaas = {
  id?: string;
  event?: string;
  payment?: { id?: string; status?: string; subscription?: string | null };
  invoice?: { id?: string; status?: string };
};
