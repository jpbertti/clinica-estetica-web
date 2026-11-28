import { supabase } from '@/lib/supabase';
import type { ProductModel } from '@/types/models';
import { otimizarImagem, CACHE_UPLOAD } from '@/features/fotos/utils/compressImage';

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
  precoPromocional: row.preco_promocional != null ? Number(row.preco_promocional) : null,
  dataInicioPromocao: row.data_inicio_promocao ?? null,
  dataFimPromocao: row.data_fim_promocao ?? null,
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
      preco_promocional: input.precoPromocional ?? null,
      data_inicio_promocao: input.precoPromocional ? input.dataInicioPromocao ?? null : null,
      data_fim_promocao: input.precoPromocional ? input.dataFimPromocao ?? null : null,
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

  /** Compras do próprio cliente logado (sem custo nem comissão do produto). */
  async getMyPurchases() {
    const { data, error } = await supabase.rpc('minhas_compras_produtos');
    if (error) throw error;
    return ((data ?? []) as any[]).map((r) => ({
      id: r.id as string,
      criado_em: r.criado_em as string,
      quantidade: Number(r.quantidade ?? 0),
      valor_total: Number(r.valor_total ?? 0),
      forma_pagamento: (r.forma_pagamento as string | null) ?? null,
      produtos: r.produto_id
        ? { id: r.produto_id as string, nome: r.produto_nome as string, imagem_url: r.produto_imagem_url ?? null }
        : null,
      profissional: r.profissional_id
        ? { id: r.profissional_id as string, nome_completo: (r.profissional_nome as string) ?? '' }
        : null,
    }));
  },

  /** Compras de um cliente na clínica (tela da equipe). */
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
  /** As `limite` vendas mais recentes (a tela pede mais com "Mostrar mais"). */
  async listMovements(clinicaId: string, filter?: { tipo?: 'todos' | 'entrada' | 'saida'; limite?: number }) {
    const { data, error } = await supabase
      .from('vendas_produtos')
      .select(
        'id, produto_id, quantidade, valor_total, valor_unitario, forma_pagamento, criado_em, cliente_id, profissional_id, produtos ( id, nome, imagem_url ), cliente:perfis!vendas_produtos_cliente_id_fkey ( id, nome_completo ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(filter?.limite ?? 50);
    if (error) throw error;
    let rows = data ?? [];
    if (filter?.tipo === 'saida') rows = rows.filter((r: any) => Number(r.quantidade) > 0);
    if (filter?.tipo === 'entrada') rows = rows.filter((r: any) => Number(r.quantidade) < 0);
    return rows;
  },

  /**
   * Registra venda em `vendas_produtos`. O banco recalcula preço (promoção
   * valendo ou preço normal), total e estoque; o valor enviado é só referência.
   */
  async registerSale(input: {
    clinicaId: string;
    produtoId: string;
    quantidade: number;
    valorUnitario: number;
    caixaId: string;
    clienteId?: string | null;
    profissionalId?: string | null;
    formaPagamento: string;
    parcelas?: number;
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
      parcelas: input.formaPagamento === 'cartao_credito' ? Math.max(1, input.parcelas ?? 1) : 1,
    });
    if (error) throw error;
    // NÃO baixar estoque aqui: o trigger `fn_processar_venda_produto` (AFTER INSERT
    // em vendas_produtos) já decrementa `produtos.estoque_atual` e registra em
    // `historico_estoque`. Baixar aqui também causava baixa DOBRADA do estoque.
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

  async uploadProductImage(original: File): Promise<string> {
    const file = await otimizarImagem(original, 1200);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const fileName = `prod_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('produtos')
      .upload(fileName, file, { cacheControl: CACHE_UPLOAD, upsert: false });
    if (error) {
      const r2 = await supabase.storage.from('servicos').upload(fileName, file, { cacheControl: CACHE_UPLOAD, upsert: false });
      if (r2.error) throw r2.error;
      const { data } = supabase.storage.from('servicos').getPublicUrl(fileName);
      return data.publicUrl;
    }
    const { data } = supabase.storage.from('produtos').getPublicUrl(fileName);
    return data.publicUrl;
  },
};
