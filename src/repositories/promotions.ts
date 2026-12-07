import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { TablesInsert } from '@/types/database';
import type { PacoteTemplateModel, PromotionModel, ServiceModel } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';

const _consulta = () => supabase.from('promocoes').select(PROMO_SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapService = (row: NonNullable<Linha['servico']>): ServiceModel => ({
  id: row.id,
  nome: row.nome,
  descricao: row.descricao,
  preco: Number(row.preco ?? 0),
  duracaoMinutos: Number(row.duracao_minutos ?? 0),
  categoriaId: row.categoria_id,
  imagemUrl: row.imagem_url,
  ativo: row.ativo ?? true,
  precoPromocional: row.preco_promocional,
  dataInicioPromocao: row.data_inicio_promocao,
  dataFimPromocao: row.data_fim_promocao,
});

const mapPacote = (row: NonNullable<Linha['pacote']>): PacoteTemplateModel => ({
  id: row.id,
  titulo: row.titulo,
  descricao: row.descricao,
  valorTotal: Number(row.valor_total ?? 0),
  quantidadeSessoes: Number(row.quantidade_sessoes ?? 0),
  imagemUrl: row.imagem_url,
  categoriaId: row.categoria_id,
  ativo: row.ativo ?? true,
  comissaoPercentual: row.comissao_percentual,
  precoPromocional: row.valor_promocional,
  dataInicioPromocao: row.data_inicio_promocao,
  dataFimPromocao: row.data_fim_promocao,
  servicos: [],
});

const map = (row: Linha): PromotionModel => ({
  id: row.id,
  titulo: row.titulo,
  subtitulo: row.subtitulo,
  imagemUrl: row.imagem_url,
  servicoId: row.servico_id,
  pacoteId: row.pacote_id,
  ordem: Number(row.ordem ?? 0),
  ativo: row.ativo ?? true,
  servico: row.servico ? mapService(row.servico) : null,
  pacote: row.pacote ? mapPacote(row.pacote) : null,
});

const PROMO_SELECT = `
  *,
  servico:servicos ( id, nome, descricao, preco, duracao_minutos, categoria_id, imagem_url, ativo, preco_promocional, data_inicio_promocao, data_fim_promocao ),
  pacote:pacotes_templates ( id, titulo, descricao, valor_total, quantidade_sessoes, imagem_url, categoria_id, ativo, comissao_percentual, valor_promocional, data_inicio_promocao, data_fim_promocao )
`;

export const promotionsRepo = {
  async listActive(clinicaId: string): Promise<PromotionModel[]> {
    const { data, error } = await supabase
      .from('promocoes')
      .select(PROMO_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async listAll(clinicaId: string): Promise<PromotionModel[]> {
    const { data, error } = await supabase
      .from('promocoes')
      .select(PROMO_SELECT)
      .eq('clinica_id', clinicaId)
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async upsert(clinicaId: string, input: Partial<PromotionModel>) {
    const payload: Partial<TablesInsert<'promocoes'>> = {
      id: input.id,
      titulo: input.titulo,
      subtitulo: input.subtitulo ?? undefined,
      imagem_url: input.imagemUrl ?? undefined,
      servico_id: input.servicoId,
      pacote_id: input.pacoteId,
      ordem: input.ordem,
      ativo: input.ativo,
    };
    if (!input.id) payload.clinica_id = clinicaId;
    const { error } = await supabase.from('promocoes').upsert(payload as TablesInsert<'promocoes'>);
    if (error) throw error;
  },

  async remove(id: string) {
    const { error } = await supabase.from('promocoes').delete().eq('id', id);
    if (error) throw error;
  },

  /** Imagem da promoção, na pasta da clínica do bucket `promocoes`. */
  async uploadImage(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('promocoes', clinicaId, original, { prefixo: 'promo' });
  },
};
