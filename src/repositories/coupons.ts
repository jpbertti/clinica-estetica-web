import { supabase } from '@/lib/supabase';
import type { CupomModel, CupomTipo } from '@/types/models';

const map = (row: any): CupomModel => ({
  id: row.id,
  codigo: row.codigo,
  tipo: row.tipo as CupomTipo,
  valor: Number(row.valor ?? 0),
  descricao: row.descricao ?? null,
  ativo: row.ativo ?? true,
  validade: row.validade ?? null,
  maxUsos: row.max_usos ?? null,
  usos: row.usos ?? 0,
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
};

export type CupomValidacao =
  | { ok: true; codigo: string; tipo: CupomTipo; valor: number }
  | { ok: false; motivo: string };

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
    });
    if (error) throw error;
  },

  async update(id: string, patch: Partial<CupomInput>): Promise<void> {
    const row: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
    if (patch.codigo !== undefined) row.codigo = patch.codigo.trim().toUpperCase();
    if (patch.tipo !== undefined) row.tipo = patch.tipo;
    if (patch.valor !== undefined) row.valor = patch.valor;
    if (patch.descricao !== undefined) row.descricao = patch.descricao || null;
    if (patch.ativo !== undefined) row.ativo = patch.ativo;
    if (patch.validade !== undefined) row.validade = patch.validade || null;
    if (patch.maxUsos !== undefined) row.max_usos = patch.maxUsos ?? null;
    const { error } = await supabase.from('cupons').update(row).eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('cupons').delete().eq('id', id);
    if (error) throw error;
  },

  /** Valida um cupom (preview) via RPC pública. */
  async validar(codigo: string): Promise<CupomValidacao> {
    const { data, error } = await supabase.rpc('validar_cupom', { p_codigo: codigo });
    if (error) return { ok: false, motivo: 'erro' };
    return data as CupomValidacao;
  },
};
