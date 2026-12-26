import { supabase } from '@/lib/supabase';
import type { Tables, TablesInsert } from '@/types/database';
import type { ProductModel } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { unwrap } from '@/lib/appError';
import { fimDaPromocao, inicioDaPromocao } from '@/utils/promocao';

const mapProduct = (row: Tables<'produtos'>): ProductModel => ({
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
    const data = await unwrap(q);
    return (data ?? []).map(mapProduct);
  },

  async getById(id: string) {
    const data = await unwrap(supabase.from('produtos').select('*').eq('id', id).maybeSingle());
    return data ? mapProduct(data) : null;
  },

  /**
   * Grava só os campos recebidos (T-21). `estoqueLido`: se o estoque mudou desde
   * que a tela abriu (uma venda), não grava por cima e devolve `false`.
   */
  async atualizar(id: string, input: Partial<ProductModel>, estoqueLido?: number): Promise<boolean> {
    let q = supabase
      .from('produtos')
      .update({
        nome: input.nome,
        descricao: input.descricao,
        preco_venda: input.precoVenda,
        preco_custo: input.precoCusto,
        estoque_atual: input.estoqueAtual,
        estoque_minimo: input.estoqueMinimo,
        imagem_url: input.imagemUrl,
        ativo: input.ativo,
        data_vencimento: input.dataVencimento,
        codigo_barras: input.codigoBarras,
        preco_promocional: input.precoPromocional,
        data_inicio_promocao: inicioDaPromocao(input.dataInicioPromocao),
        data_fim_promocao: fimDaPromocao(input.dataFimPromocao),
      })
      .eq('id', id);
    if (input.estoqueAtual !== undefined && estoqueLido !== undefined) {
      // Produto sem estoque gravado (nulo) aparece como 0 na tela.
      q = estoqueLido === 0 ? q.or('estoque_atual.eq.0,estoque_atual.is.null') : q.eq('estoque_atual', estoqueLido);
    }
    const linhas = await unwrap(q.select('id'));
    return (linhas ?? []).length > 0;
  },

  async upsert(clinicaId: string, input: Partial<ProductModel>): Promise<ProductModel> {
    const payload: Partial<TablesInsert<'produtos'>> = {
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
      data_inicio_promocao: input.precoPromocional ? inicioDaPromocao(input.dataInicioPromocao) ?? null : null,
      data_fim_promocao: input.precoPromocional ? fimDaPromocao(input.dataFimPromocao) ?? null : null,
    };
    // Sempre incluir clinica_id: o upsert roda como INSERT...ON CONFLICT, e a RLS
    // (WITH CHECK is_clinic_admin(clinica_id)) é avaliada sobre a linha proposta —
    // sem clinica_id ela fica NULL e o INSERT é negado (bug ao editar/adicionar foto).
    payload.clinica_id = clinicaId;
    const data = await unwrap(supabase
      .from('produtos')
      .upsert(payload as TablesInsert<'produtos'>)
      .select('*')
      .single());
    return mapProduct(data);
  },

  async remove(id: string) {
    await unwrap(supabase.from('produtos').delete().eq('id', id));
  },

  /** Compras do próprio cliente logado (sem custo nem comissão do produto). */
  async getMyPurchases() {
    const data = await unwrap(supabase.rpc('minhas_compras_produtos'));
    return (data ?? []).map((r) => ({
      id: r.id,
      criado_em: r.criado_em,
      quantidade: Number(r.quantidade ?? 0),
      valor_total: Number(r.valor_total ?? 0),
      forma_pagamento: r.forma_pagamento ?? null,
      produtos: r.produto_id
        ? { id: r.produto_id, nome: r.produto_nome, imagem_url: r.produto_imagem_url ?? null }
        : null,
      profissional: r.profissional_id
        ? { id: r.profissional_id, nome_completo: r.profissional_nome ?? '' }
        : null,
    }));
  },

  /** Compras de um cliente na clínica (tela da equipe). */
  async getPurchasesByClient(clienteId: string) {
    const data = await unwrap(supabase
      .from('vendas_produtos')
      .select(
        '*, produtos ( id, nome, imagem_url ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false }));
    return data ?? [];
  },

  /** Histórico de vendas (entradas/saídas de estoque). Filtra por tipo. */
  /** As `limite` vendas mais recentes (a tela pede mais com "Mostrar mais"). */
  async listMovements(clinicaId: string, filter?: { tipo?: 'todos' | 'entrada' | 'saida'; limite?: number }) {
    const data = await unwrap(supabase
      .from('vendas_produtos')
      .select(
        'id, produto_id, quantidade, valor_total, valor_unitario, forma_pagamento, criado_em, cliente_id, profissional_id, produtos ( id, nome, imagem_url ), cliente:perfis!vendas_produtos_cliente_id_fkey ( id, nome_completo ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(filter?.limite ?? 50));
    let rows = data ?? [];
    if (filter?.tipo === 'saida') rows = rows.filter((r) => Number(r.quantidade) > 0);
    if (filter?.tipo === 'entrada') rows = rows.filter((r) => Number(r.quantidade) < 0);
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
    await unwrap(supabase.from('vendas_produtos').insert({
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
    }));
    // NÃO baixar estoque aqui: o trigger `fn_processar_venda_produto` (AFTER INSERT
    // em vendas_produtos) já decrementa `produtos.estoque_atual` e registra em
    // `historico_estoque`. Baixar aqui também causava baixa DOBRADA do estoque.
    return valorTotal;
  },

  async getSaleDetails(saleId: string) {
    const data = await unwrap(supabase
      .from('vendas_produtos')
      .select(
        '*, produtos ( id, nome, imagem_url ), cliente:perfis!vendas_produtos_cliente_id_fkey ( id, nome_completo ), profissional:perfis!vendas_produtos_profissional_id_fkey ( id, nome_completo )'
      )
      .eq('id', saleId)
      .maybeSingle());
    return data;
  },

  /** Imagem do produto, na pasta da clínica do bucket `produtos`. */
  async uploadProductImage(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('produtos', clinicaId, original, { prefixo: 'prod' });
  },
};

/** Compra de produto de um cliente, como a tela da equipe recebe. */
export type CompraCliente = Awaited<ReturnType<typeof productsRepo.getPurchasesByClient>>[number];
/** Venda (movimento de estoque) da lista de produtos. */
export type MovimentoProduto = Awaited<ReturnType<typeof productsRepo.listMovements>>[number];
