// Resultado do mês do financeiro (item 11.1.4), vindo de financeiro_resultado,
// que confere a permissão 'financeiro' (migration 20261223000000_financeiro_resultado.sql).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { LinhaResultado } from '@/features/financeiro/resultado';

export const resultadoRepo = {
  /** Linhas do mês (AAAA-MM) e do mês anterior. */
  async doMes(clinicaId: string, mes: string): Promise<LinhaResultado[]> {
    const data = await unwrap(supabase.rpc('financeiro_resultado', { p_clinica: clinicaId, p_mes: `${mes}-01` }));
    return (data ?? []).map((r) => ({ chave: r.chave, mes: Number(r.mes ?? 0), anterior: Number(r.anterior ?? 0) }));
  },
};
