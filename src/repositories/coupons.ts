import { supabase } from '@/lib/supabase';
import type { Tables, TablesUpdate } from '@/types/database';
import type { CicloCobranca, CupomModel, CupomTipo } from '@/types/models';

const map = (row: Tables<'cupons'>): CupomModel => ({
  id: row.id,
  codigo: row.codigo,
  tipo: row.tipo as CupomTipo,
  valor: Number(row.valor ?? 0),
  descricao: row.descricao ?? null,
  ativo: row.ativo ?? true,
  validade: row.validade ?? null,
  maxUsos: row.max_usos ?? null,
  usos: row.usos ?? 0,
  duracaoCobrancas: row.duracao_cobrancas === undefined ? 1 : row.duracao_cobrancas,
  planosIds: row.planos_ids?.length ? row.planos_ids : null,
  ciclos: row.ciclos?.length ? (row.ciclos as CicloCobranca[]) : null,
  criadoEm: row.criado_em,
});

export type CupomInput = {
  codigo: string;
  tipo: CupomTipo;
  valor: number;
  descricao?: string | null;
  ativo?: boolean;
  validade?: string | null;
  maxUsos?: number | null;
  duracaoCobrancas?: number | null;
  planosIds?: string[] | null;
  ciclos?: CicloCobranca[] | null;
};

export type CupomValidacao =
  | { ok: true; codigo: string; tipo: CupomTipo; valor: number; duracao: number | null }
  // 'invalido' cobre não existe, inativo, expirado e esgotado (resposta genérica, item 2.12).
  | { ok: false; motivo: 'invalido' | 'plano' | 'ciclo' | 'muitas_tentativas' | 'sem_login' | 'erro' };

const lista = <T,>(v: T[] | null | undefined) => (v && v.length ? v : null);

export const couponsRepo = {
  /** Lista todos os cupons (super admin). */
  async list(): Promise<CupomModel[]> {
    const { data, error } = await supabase.from('cupons').select('*').order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async create(input: CupomInput): Promise<void> {
    const { error } = await supabase.from('cupons').insert({
      codigo: input.codigo.trim().toUpperCase(),
      tipo: input.tipo,
      valor: input.valor,
      descricao: input.descricao ?? null,
      ativo: input.ativo ?? true,
      validade: input.validade || null,
      max_usos: input.maxUsos ?? null,
      duracao_cobrancas: input.duracaoCobrancas === undefined ? 1 : input.duracaoCobrancas,
      planos_ids: lista(input.planosIds),
      ciclos: lista(input.ciclos),
    });
    if (error) throw error;
  },

  async update(id: string, patch: Partial<CupomInput>): Promise<void> {
    const row: TablesUpdate<'cupons'> = { atualizado_em: new Date().toISOString() };
    if (patch.codigo !== undefined) row.codigo = patch.codigo.trim().toUpperCase();
    if (patch.tipo !== undefined) row.tipo = patch.tipo;
    if (patch.valor !== undefined) row.valor = patch.valor;
    if (patch.descricao !== undefined) row.descricao = patch.descricao || null;
    if (patch.ativo !== undefined) row.ativo = patch.ativo;
    if (patch.validade !== undefined) row.validade = patch.validade || null;
    if (patch.maxUsos !== undefined) row.max_usos = patch.maxUsos ?? null;
    if (patch.duracaoCobrancas !== undefined) row.duracao_cobrancas = patch.duracaoCobrancas;
    if (patch.planosIds !== undefined) row.planos_ids = lista(patch.planosIds);
    if (patch.ciclos !== undefined) row.ciclos = lista(patch.ciclos);
    const { error } = await supabase.from('cupons').update(row).eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('cupons').delete().eq('id', id);
    if (error) throw error;
  },

  /** Valida um cupom (preview) via RPC pública, para o plano e o ciclo escolhidos. */
  async validar(codigo: string, planoId?: string, ciclo?: CicloCobranca): Promise<CupomValidacao> {
    const { data, error } = await supabase.rpc('validar_cupom', {
      p_codigo: codigo,
      p_plano_id: planoId,
      p_ciclo: ciclo,
    });
    if (error) return { ok: false, motivo: 'erro' };
    return data as CupomValidacao;
  },
};
