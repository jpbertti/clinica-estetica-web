import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { TablesInsert } from '@/types/database';
import type { PacoteTemplateModel, PromotionModel, ServiceModel } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { unwrap } from '@/lib/appError';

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
const PROMO_CLIENTE_SELECT = `${PROMO_SELECT}, clinica:clinicas ( id, slug, nome_comercial )`;
const _consultaCliente = () => supabase.from('promocoes').select(PROMO_CLIENTE_SELECT);
type LinhaCliente = QueryData<ReturnType<typeof _consultaCliente>>[number];

/** Máximo de banners no carrossel da cliente. */
export const MAX_PROMOS_CLIENTE = 12;

export const promotionsRepo = {
  async listActive(clinicaId: string): Promise<PromotionModel[]> {
    const data = await unwrap(supabase
      .from('promocoes')
      .select(PROMO_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('ordem'));
    return (data ?? []).map(map);
  },

  /**
   * Promoções para a cliente logada: das clínicas com agendamento futuro,
   * favoritas, já atendidas e visitadas, nessa ordem (minhas_clinicas_promocao).
   * Dentro de cada clínica, na ordem que a clínica definiu.
   */
  async listParaCliente(): Promise<PromotionModel[]> {
    const clinicas = await unwrap(supabase.rpc('minhas_clinicas_promocao'));
    const ids = (clinicas ?? []).map((c) => c.clinica_id);
    if (ids.length === 0) return [];
    const data = await unwrap(supabase
      .from('promocoes')
      .select(PROMO_CLIENTE_SELECT)
      .in('clinica_id', ids)
      .eq('ativo', true)
      .order('ordem'));
    const posicao = new Map(ids.map((id, i) => [id, i]));
    return (data ?? [])
      .slice()
      .sort((a, b) => (posicao.get(a.clinica_id) ?? 0) - (posicao.get(b.clinica_id) ?? 0) || Number(a.ordem ?? 0) - Number(b.ordem ?? 0))
      .slice(0, MAX_PROMOS_CLIENTE)
      .map((row: LinhaCliente) => ({
        ...map(row),
        clinica: row.clinica ? { id: row.clinica.id, slug: row.clinica.slug, nome: row.clinica.nome_comercial } : null,
      }));
  },

  async listAll(clinicaId: string): Promise<PromotionModel[]> {
    const data = await unwrap(supabase
      .from('promocoes')
      .select(PROMO_SELECT)
      .eq('clinica_id', clinicaId)
      .order('ordem'));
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
    await unwrap(supabase.from('promocoes').upsert(payload as TablesInsert<'promocoes'>));
  },

  async remove(id: string) {
    await unwrap(supabase.from('promocoes').delete().eq('id', id));
  },

  /** Imagem da promoção, na pasta da clínica do bucket `promocoes`. */
  async uploadImage(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('promocoes', clinicaId, original, { prefixo: 'promo' });
  },
};
