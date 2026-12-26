// Despesas do financeiro (item 11.1): linhas de `contas` com despesa = true.
// Ler é direto na tabela (a RLS filtra por 'financeiro'); toda escrita passa
// pelas funções do banco (migration 20261219000000_financeiro_despesas.sql).
import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import { unwrap } from '@/lib/appError';
import { EXTENSAO_COMPROVANTE, limitesDoMes, type Despesa } from '@/features/financeiro/despesas';

const BUCKET = 'comprovantes';

export type EscopoDespesa = 'esta' | 'proximas';

export type DadosDespesa = {
  titulo: string;
  categoria: string;
  valor: number;
  vencimento: string;
  fornecedor?: string | null;
  forma?: string | null;
  observacao?: string | null;
  comprovantePath?: string | null;
};

const vazioNulo = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

export const despesaDaLinha = (r: Tables<'contas'>): Despesa => ({
  id: r.id,
  clinicaId: r.clinica_id,
  titulo: r.titulo,
  categoria: r.categoria ?? 'outros',
  valor: Number(r.valor ?? 0),
  vencimento: String(r.data_vencimento).slice(0, 10),
  status: r.status_pagamento === 'pago' ? 'pago' : 'pendente',
  pagoEm: r.data_pagamento,
  forma: r.forma_pagamento,
  fornecedor: r.fornecedor,
  observacao: r.descricao,
  serieId: r.serie_id,
  comprovantePath: r.comprovante_path,
  caixaId: r.caixa_id,
});

export const despesasRepo = {
  /** Despesas que vencem no mês, mais as pendentes vencidas antes dele. */
  async doMes(clinicaId: string, mes: string): Promise<Despesa[]> {
    const { inicio, fim } = limitesDoMes(mes);
    const data = await unwrap(supabase
      .from('contas')
      .select('*')
      .eq('clinica_id', clinicaId)
      .eq('despesa', true)
      .or(`and(data_vencimento.gte.${inicio},data_vencimento.lte.${fim}),and(status_pagamento.eq.pendente,data_vencimento.lt.${inicio})`)
      .order('data_vencimento', { ascending: true }));
    return (data ?? []).map(despesaDaLinha);
  },

  async obter(id: string): Promise<Despesa | null> {
    const data = await unwrap(supabase.from('contas').select('*').eq('id', id).eq('despesa', true).maybeSingle());
    return data ? despesaDaLinha(data) : null;
  },

  /** Cria a despesa `vezes` vezes, uma por mês (1 a 60). Devolve o id da primeira. */
  async criar(clinicaId: string, d: DadosDespesa, vezes = 1): Promise<string> {
    return unwrap(supabase.rpc('criar_despesa', {
      p_clinica: clinicaId,
      p_titulo: d.titulo.trim(),
      p_categoria: d.categoria,
      p_valor: d.valor,
      p_vencimento: d.vencimento,
      p_fornecedor: vazioNulo(d.fornecedor),
      p_forma: d.forma ?? null,
      p_observacao: vazioNulo(d.observacao),
      p_vezes: vezes,
      p_comprovante: d.comprovantePath ?? null,
    }));
  },

  async atualizar(id: string, d: DadosDespesa, escopo: EscopoDespesa = 'esta'): Promise<void> {
    await unwrap(supabase.rpc('atualizar_despesa', {
      p_id: id,
      p_titulo: d.titulo.trim(),
      p_categoria: d.categoria,
      p_valor: d.valor,
      p_vencimento: d.vencimento,
      p_fornecedor: vazioNulo(d.fornecedor),
      p_forma: d.forma ?? null,
      p_observacao: vazioNulo(d.observacao),
      p_comprovante: d.comprovantePath ?? null,
      p_escopo: escopo,
    }));
  },

  /** Exclui (só pendentes) e apaga os comprovantes das linhas que saíram. */
  async excluir(id: string, escopo: EscopoDespesa = 'esta'): Promise<void> {
    const arquivos = await unwrap(supabase.rpc('excluir_despesa', { p_id: id, p_escopo: escopo }));
    if (arquivos?.length) await supabase.storage.from(BUCKET).remove(arquivos);
  },

  /** Pagar: por fora (na data informada) ou pelo caixa aberto (agora). */
  async pagar(id: string, p: { data: string; forma: string; doCaixa: boolean }): Promise<void> {
    await unwrap(supabase.rpc('pagar_despesa', {
      p_id: id,
      p_data: p.doCaixa ? null : p.data,
      p_forma: p.forma,
      p_do_caixa: p.doCaixa,
    }));
  },

  async desfazerPagamento(id: string): Promise<void> {
    await unwrap(supabase.rpc('desfazer_pagamento_despesa', { p_id: id }));
  },

  /** Envia o comprovante para {clinica}/{aleatório}.{ext} e devolve o caminho. */
  async enviarComprovante(clinicaId: string, arquivo: File): Promise<string> {
    const ext = EXTENSAO_COMPROVANTE[arquivo.type] ?? 'pdf';
    const caminho = `${clinicaId}/${crypto.randomUUID()}.${ext}`;
    await unwrap(supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false }));
    return caminho;
  },

  async apagarComprovante(caminho: string): Promise<void> {
    await supabase.storage.from(BUCKET).remove([caminho]);
  },

  /** Link temporário (5 min) para abrir o comprovante. */
  async linkComprovante(caminho: string): Promise<string> {
    const data = await unwrap(supabase.storage.from(BUCKET).createSignedUrl(caminho, 300));
    return data.signedUrl;
  },
};
