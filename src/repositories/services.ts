import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { ServiceModel } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';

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
});

const SERVICE_SELECT =
  'id, nome, descricao, preco, duracao_minutos, categoria_id, imagem_url, ativo, preco_promocional, data_inicio_promocao, data_fim_promocao, categoria:categorias ( id, nome )';

export const servicesRepo = {
  async listActive(clinicaId: string): Promise<ServiceModel[]> {
    const { data, error } = await supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('nome');
    if (error) throw error;
    return (data ?? []).map(mapService);
  },

  async listAll(clinicaId: string): Promise<ServiceModel[]> {
    const { data, error } = await supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .order('nome');
    if (error) throw error;
    return (data ?? []).map(mapService);
  },

  /** Busca um serviço pelo ID (não exige clinica — RLS já filtra). */
  async getById(id: string): Promise<ServiceModel | null> {
    const { data, error } = await supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapService(data) : null;
  },

  async listCategories(
    clinicaId: string,
  ): Promise<{ id: string; nome: string; iconeUrl?: string | null; icone?: string | null }[]> {
    const { data, error } = await supabase
      .from('categorias')
      .select('id, nome, icone_url, ordem')
      .eq('clinica_id', clinicaId)
      .order('ordem', { ascending: true });
    if (error) throw error;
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
    const { data, error } = await supabase
      .from('servicos')
      .select(SERVICE_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .ilike('nome', `%${q}%`)
      .order('nome');
    if (error) throw error;
    return (data ?? []).map(mapService);
  },

  async create(clinicaId: string, input: Partial<ServiceModel> & Pick<ServiceModel, 'nome' | 'preco'>) {
    const { data, error } = await supabase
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
        data_inicio_promocao: input.dataInicioPromocao,
        data_fim_promocao: input.dataFimPromocao,
      })
      .select(SERVICE_SELECT)
      .single();
    if (error) throw error;
    return mapService(data);
  },

  async update(id: string, input: Partial<ServiceModel>) {
    const { error } = await supabase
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
        data_inicio_promocao: input.dataInicioPromocao,
        data_fim_promocao: input.dataFimPromocao,
      })
      .eq('id', id);
    if (error) throw error;
  },

  async remove(id: string) {
    const { error } = await supabase.from('servicos').delete().eq('id', id);
    if (error) throw error;
  },

  async createCategory(
    clinicaId: string,
    input: { nome: string; iconeUrl?: string | null; ordem?: number },
  ) {
    const { data, error } = await supabase
      .from('categorias')
      .insert({
        clinica_id: clinicaId,
        nome: input.nome,
        icone_url: input.iconeUrl,
        ordem: input.ordem ?? 999,
      })
      .select('id, nome, icone_url, ordem')
      .single();
    if (error) throw error;
    return data;
  },

  async updateCategory(id: string, input: { nome?: string; iconeUrl?: string | null; ordem?: number }) {
    const { error } = await supabase
      .from('categorias')
      .update({
        nome: input.nome,
        icone_url: input.iconeUrl,
        ordem: input.ordem,
      })
      .eq('id', id);
    if (error) throw error;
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
    const { error } = await supabase.from('categorias').delete().eq('id', id);
    if (error) throw error;
  },

  /** Imagem do serviço ou pacote, na pasta da clínica do bucket `servicos`. */
  async uploadServiceImage(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('servicos', clinicaId, original, { prefixo: 'procedimento' });
  },
};
