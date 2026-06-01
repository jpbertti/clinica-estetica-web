import { supabase } from '@/lib/supabase';
import type { ProductModel } from '@/types/models';

const mapProduct = (row: any): ProductModel => ({
  id: row.id,
  nome: row.nome,
  descricao: row.descricao,
  precoVenda: Number(row.preco_venda ?? 0),
  precoCusto: row.preco_custo,
  comissaoPercentual: row.comissao_percentual,
  estoqueAtual: Number(row.estoque_atual ?? 0),
  estoqueMinimo: Number(row.estoque_minimo ?? 0),
  imagemUrl: row.imagem_url,
  ativo: row.ativo ?? true,
  dataVencimento: row.data_vencimento,
  codigoBarras: row.codigo_barras,
});

export const productsRepo = {
  async list(clinicaId: string, activeOnly = false): Promise<ProductModel[]> {
    let q = supabase
      .from('produtos')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('nome');
    if (activeOnly) q = q.eq('ativo', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map(mapProduct);
  },

  async getById(id: string) {
    const { data, error } = await supabase.from('produtos').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? mapProduct(data) : null;
  },

  async upsert(clinicaId: string, input: Partial<ProductModel>): Promise<ProductModel> {
    const payload: Record<string, any> = {
      id: input.id,
      nome: input.nome,
      descricao: input.descricao,
      preco_venda: input.precoVenda,
      preco_custo: input.precoCusto,
      comissao_percentual: input.comissaoPercentual,
      estoque_atual: input.estoqueAtual,
      estoque_minimo: input.estoqueMinimo,
      imagem_url: input.imagemUrl,
      ativo: input.ativo ?? true,
      data_vencimento: input.dataVencimento,
      codigo_barras: input.codigoBarras ?? null,
    };
    // Sempre incluir clinica_id: o upsert roda como INSERT...ON CONFLICT, e a RLS
    // (WITH CHECK is_clinic_admin(clinica_id)) é avaliada sobre a linha proposta —
    // sem clinica_id ela fica NULL e o INSERT é negado (bug ao editar/adicionar foto).
    payload.clinica_id = clinicaId;
    const { data, error } = await supabase.from('produtos').upsert(payload).select('*').single();
    if (error) throw error;
    return mapProduct(data);
  },

  async remove(id: string) {
    const { error } = await supabase.from('produtos').delete().eq('id', id);
    if (error) throw error;
  },

  async getPurchasesByClient(clienteId: string) {
    const { data, error } = await supabase
      .from('vendas_produtos')
      .select(
        '*, produtos ( id, nome, imagem_url ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  /** Histórico de vendas (entradas/saídas de estoque). Filtra por tipo. */
  async listMovements(clinicaId: string, filter?: { tipo?: 'todos' | 'entrada' | 'saida' }) {
    const { data, error } = await supabase
      .from('vendas_produtos')
      .select(
        'id, produto_id, quantidade, valor_total, valor_unitario, forma_pagamento, criado_em, cliente_id, profissional_id, produtos ( id, nome, imagem_url ), cliente:perfis!vendas_produtos_cliente_id_fkey ( id, nome_completo ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    let rows = data ?? [];
    if (filter?.tipo === 'saida') rows = rows.filter((r: any) => Number(r.quantidade) > 0);
    if (filter?.tipo === 'entrada') rows = rows.filter((r: any) => Number(r.quantidade) < 0);
    return rows;
  },

  /** Registra venda em `vendas_produtos` e decrementa estoque. */
  async registerSale(input: {
    clinicaId: string;
    produtoId: string;
    quantidade: number;
    valorUnitario: number;
    caixaId: string;
    clienteId?: string | null;
    profissionalId?: string | null;
    formaPagamento: string;
  }) {
    const valorTotal = Number((input.quantidade * input.valorUnitario).toFixed(2));
    const { error } = await supabase.from('vendas_produtos').insert({
      clinica_id: input.clinicaId,
      produto_id: input.produtoId,
      quantidade: input.quantidade,
      valor_unitario: input.valorUnitario,
      valor_total: valorTotal,
      caixa_id: input.caixaId,
      cliente_id: input.clienteId ?? null,
      profissional_id: input.profissionalId ?? null,
      forma_pagamento: input.formaPagamento,
    });
    if (error) throw error;
    // Decrementa estoque via RPC se existir, senão direto:
    const { data: produto } = await supabase
      .from('produtos')
      .select('estoque_atual')
      .eq('id', input.produtoId)
      .maybeSingle();
    if (produto) {
      const novo = Math.max(0, Number(produto.estoque_atual ?? 0) - input.quantidade);
      await supabase.from('produtos').update({ estoque_atual: novo }).eq('id', input.produtoId);
    }
    return valorTotal;
  },

  async getSaleDetails(saleId: string) {
    const { data, error } = await supabase
      .from('vendas_produtos')
      .select(
        '*, produtos ( id, nome, imagem_url ), cliente:perfis!vendas_produtos_cliente_id_fkey ( id, nome_completo ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('id', saleId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async uploadProductImage(file: File): Promise<string> {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const fileName = `prod_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('produtos')
      .upload(fileName, file, { cacheControl: '3600', upsert: false });
    if (error) {
      const r2 = await supabase.storage.from('servicos').upload(fileName, file, { cacheControl: '3600', upsert: false });
      if (r2.error) throw r2.error;
      const { data } = supabase.storage.from('servicos').getPublicUrl(fileName);
      return data.publicUrl;
    }
    const { data } = supabase.storage.from('produtos').getPublicUrl(fileName);
    return data.publicUrl;
  },
};
