import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { ServiceModel } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { unwrap } from '@/lib/appError';
import { fimDaPromocao, inicioDaPromocao } from '@/utils/promocao';

const _consulta = () => supabase.from('servicos').select(SERVICE_SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapService = (row: Linha): ServiceModel => ({
  id: row.id,
  nome: row.nome,
  descricao: row.descricao,
  preco: Number(row.preco ?? 0),
  duracaoMinutos: Number(row.duracao_minutos ?? 0),
  categoriaId: row.categoria_id,
  categoriaNome: row.categoria?.nome,
  imagemUrl: row.imagem_url,
  ativo: row.ativo ?? true,
  precoPromocional: row.preco_promocional,
  dataInicioPromocao: row.data_inicio_promocao,
  dataFimPromocao: row.data_fim_promocao,
  retornoDias: row.retorno_dias,
});

const SERVICE_SELECT =
  'id, nome, descricao, preco, duracao_minutos, categoria_id, imagem_url, ativo, preco_promocional, data_inicio_promocao, data_fim_promocao, retorno_dias, categoria:categorias ( id, nome )';

export const servicesRepo = {
  async listActive(clinicaId: string): Promise<ServiceModel[]> {
    const data = await unwrap(supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('nome'));
    return (data ?? []).map(mapService);
  },

  async listAll(clinicaId: string): Promise<ServiceModel[]> {
    const data = await unwrap(supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .order('nome'));
    return (data ?? []).map(mapService);
  },

  /** Busca um serviço pelo ID (não exige clinica — RLS já filtra). */
  async getById(id: string): Promise<ServiceModel | null> {
    const data = await unwrap(supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('id', id)
      .maybeSingle());
    return data ? mapService(data) : null;
  },

  async listCategories(
    clinicaId: string,
  ): Promise<{ id: string; nome: string; iconeUrl?: string | null; icone?: string | null }[]> {
    const data = await unwrap(supabase
      .from('categorias')
      .select('id, nome, icone_url, ordem')
      .eq('clinica_id', clinicaId)
      .order('ordem', { ascending: true }));
    return (data ?? []).map((r) => ({
      id: r.id,
      nome: r.nome,
      iconeUrl: r.icone_url,
      icone: null,
    }));
  },

  async search(clinicaId: string, query: string): Promise<ServiceModel[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const data = await unwrap(supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .ilike('nome', `%${q}%`)
      .order('nome'));
    return (data ?? []).map(mapService);
  },

  async create(clinicaId: string, input: Partial<ServiceModel> & Pick<ServiceModel, 'nome' | 'preco'>) {
    const data = await unwrap(supabase
      .from('servicos')
      .insert({
        clinica_id: clinicaId,
        nome: input.nome,
        descricao: input.descricao,
        preco: input.preco,
        duracao_minutos: input.duracaoMinutos,
        categoria_id: input.categoriaId,
        imagem_url: input.imagemUrl,
        ativo: input.ativo ?? true,
        preco_promocional: input.precoPromocional,
        data_inicio_promocao: inicioDaPromocao(input.dataInicioPromocao),
        data_fim_promocao: fimDaPromocao(input.dataFimPromocao),
        retorno_dias: input.retornoDias ?? null,
      })
      .select(SERVICE_SELECT)
      .single());
    return mapService(data);
  },

  async update(id: string, input: Partial<ServiceModel>) {
    await unwrap(supabase
      .from('servicos')
      .update({
        nome: input.nome,
        descricao: input.descricao,
        preco: input.preco,
        duracao_minutos: input.duracaoMinutos,
        categoria_id: input.categoriaId,
        imagem_url: input.imagemUrl,
        ativo: input.ativo,
        preco_promocional: input.precoPromocional,
        data_inicio_promocao: inicioDaPromocao(input.dataInicioPromocao),
        data_fim_promocao: fimDaPromocao(input.dataFimPromocao),
        retorno_dias: input.retornoDias,
      })
      .eq('id', id));
  },

  async remove(id: string) {
    await unwrap(supabase.from('servicos').delete().eq('id', id));
  },

  async createCategory(
    clinicaId: string,
    input: { nome: string; iconeUrl?: string | null; ordem?: number },
  ) {
    const data = await unwrap(supabase
      .from('categorias')
      .insert({
        clinica_id: clinicaId,
        nome: input.nome,
        icone_url: input.iconeUrl,
        ordem: input.ordem ?? 999,
      })
      .select('id, nome, icone_url, ordem')
      .single());
    return data;
  },

  async updateCategory(id: string, input: { nome?: string; iconeUrl?: string | null; ordem?: number }) {
    await unwrap(supabase
      .from('categorias')
      .update({
        nome: input.nome,
        icone_url: input.iconeUrl,
        ordem: input.ordem,
      })
      .eq('id', id));
  },

  async removeCategory(id: string) {
    const { data: linked } = await supabase
      .from('servicos')
      .select('id')
      .eq('categoria_id', id)
      .limit(1);
    if ((linked ?? []).length > 0) {
      throw new Error('Categoria tem serviços vinculados.');
    }
    await unwrap(supabase.from('categorias').delete().eq('id', id));
  },

  /** Imagem do serviço ou pacote, na pasta da clínica do bucket `servicos`. */
  async uploadServiceImage(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('servicos', clinicaId, original, { prefixo: 'procedimento' });
  },
};
