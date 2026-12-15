// Fluxo de caixa do financeiro (item 11.1.3): um dia por linha, vindo da função
// financeiro_fluxo, que confere a permissão 'financeiro'
// (migration 20261222000000_financeiro_fluxo.sql).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { DiaFluxo } from '@/features/financeiro/fluxo';

export const fluxoRepo = {
  async periodo(clinicaId: string, de: string, ate: string): Promise<DiaFluxo[]> {
    const data = await unwrap(supabase.rpc('financeiro_fluxo', { p_clinica: clinicaId, p_de: de, p_ate: ate }));
    return (data ?? []).map((r) => ({
      dia: String(r.dia).slice(0, 10),
      entradas: Number(r.entradas ?? 0),
      saidas: Number(r.saidas ?? 0),
      entradasPrevistas: Number(r.entradas_previstas ?? 0),
      saidasPrevistas: Number(r.saidas_previstas ?? 0),
    }));
  },
};
