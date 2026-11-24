import { supabase } from '@/lib/supabase';
import type { PacoteTemplateModel, PromotionModel, ServiceModel } from '@/types/models';
import { otimizarImagem, CACHE_UPLOAD } from '@/features/fotos/utils/compressImage';

const mapService = (row: any): ServiceModel => ({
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

const mapPacote = (row: any): PacoteTemplateModel => ({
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

const map = (row: any): PromotionModel => ({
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
    const payload: Record<string, any> = {
      id: input.id,
      titulo: input.titulo,
      subtitulo: input.subtitulo,
      imagem_url: input.imagemUrl,
      servico_id: input.servicoId,
      pacote_id: input.pacoteId,
      ordem: input.ordem,
      ativo: input.ativo,
    };
    if (!input.id) payload.clinica_id = clinicaId;
    const { error } = await supabase.from('promocoes').upsert(payload);
    if (error) throw error;
  },

  async remove(id: string) {
    const { error } = await supabase.from('promocoes').delete().eq('id', id);
    if (error) throw error;
  },

  async uploadImage(original: File): Promise<string> {
    const file = await otimizarImagem(original, 1200);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const fileName = `promo_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('promocoes')
      .upload(fileName, file, { cacheControl: CACHE_UPLOAD, upsert: false });
    if (error) {
      const r2 = await supabase.storage.from('perfis').upload(fileName, file, { cacheControl: CACHE_UPLOAD, upsert: false });
      if (r2.error) throw r2.error;
      const { data } = supabase.storage.from('perfis').getPublicUrl(fileName);
      return data.publicUrl;
    }
    const { data } = supabase.storage.from('promocoes').getPublicUrl(fileName);
    return data.publicUrl;
  },
};
