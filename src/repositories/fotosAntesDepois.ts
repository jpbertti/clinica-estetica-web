import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Tables, TablesUpdate } from '@/types/database';
import { auditoriaAcessoRepo } from './auditoriaAcesso';
import { compressImage, CACHE_UPLOAD } from '@/features/fotos/utils/compressImage';
import type {
  FotoArquivoModel,
  FotoMomento,
  FotoSessaoInput,
  FotoSessaoModel,
} from '@/types/models';
import { AppError, unwrap } from '@/lib/appError';

const BUCKET = 'antes-depois';
/** Validade da URL assinada (1h) — tempo de sobra para visualizar/imprimir. */
const SIGN_TTL = 60 * 60;

const SELECT = `
  *,
  cliente:perfis!cliente_id( nome_completo ),
  profissional:perfis!profissional_id( nome_completo ),
  agendamento:agendamento_id ( data_hora, servicos:servico_id ( nome ) ),
  arquivos:fotos_arquivos ( * )
`;

const mapArquivo = (row: Tables<'fotos_arquivos'>): FotoArquivoModel => ({
  id: row.id,
  sessaoId: row.sessao_id,
  momento: row.momento as FotoMomento,
  storagePath: row.storage_path,
  legenda: row.legenda,
  ordem: row.ordem ?? 0,
  criadoEm: row.criado_em,
});

const _consulta = () => supabase.from('fotos_sessoes').select(SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapRow = (row: Linha): FotoSessaoModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  clienteId: row.cliente_id,
  profissionalId: row.profissional_id,
  agendamentoId: row.agendamento_id,
  titulo: row.titulo,
  descricao: row.descricao,
  regiao: row.regiao,
  dataSessao: row.data_sessao,
  criadoEm: row.criado_em,
  atualizadoEm: row.atualizado_em,
  arquivos: (row.arquivos ?? [])
    .map(mapArquivo)
    .sort((a: FotoArquivoModel, b: FotoArquivoModel) => a.ordem - b.ordem),
  clienteNome: row.cliente?.nome_completo ?? null,
  profissionalNome: row.profissional?.nome_completo ?? null,
  servicoNome: row.agendamento?.servicos?.nome ?? null,
  dataHora: row.agendamento?.data_hora ?? null,
});

/** Gera URLs assinadas para todos os arquivos das sessões e as injeta em `arquivo.url`. */
async function signSessoes(sessoes: FotoSessaoModel[]): Promise<FotoSessaoModel[]> {
  const paths = sessoes.flatMap((s) => (s.arquivos ?? []).map((a) => a.storagePath));
  if (paths.length === 0) return sessoes;
  const data = await unwrap(supabase.storage.from(BUCKET).createSignedUrls(paths, SIGN_TTL));
  const urlByPath = new Map<string, string>();
  for (const item of data ?? []) {
    if (item.signedUrl && item.path) urlByPath.set(item.path, item.signedUrl);
  }
  for (const s of sessoes) {
    for (const a of s.arquivos ?? []) a.url = urlByPath.get(a.storagePath) ?? null;
  }
  return sessoes;
}

/** Avisa o log de acesso (LGPD) do que chegou à tela. */
function lidos<T extends { id: string }>(rows: T[]): T[] {
  void auditoriaAcessoRepo.registrarLeitura('fotos', rows.map((r) => r.id));
  return rows;
}

export const fotosAntesDepoisRepo = {
  /** Sessões de fotos da clínica (todos os clientes), das mais recentes; para a tela Fotos antes/depois. */
  async listByClinic(clinicaId: string, limite = 60): Promise<FotoSessaoModel[]> {
    const data = await unwrap(supabase
      .from('fotos_sessoes')
      .select(SELECT)
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(limite));
    return signSessoes(lidos((data ?? []).map(mapRow)));
  },

  async listByClient(clienteId: string): Promise<FotoSessaoModel[]> {
    const data = await unwrap(supabase
      .from('fotos_sessoes')
      .select(SELECT)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false }));
    return signSessoes(lidos((data ?? []).map(mapRow)));
  },

  async listByAppointment(agendamentoId: string): Promise<FotoSessaoModel[]> {
    const data = await unwrap(supabase
      .from('fotos_sessoes')
      .select(SELECT)
      .eq('agendamento_id', agendamentoId)
      .order('criado_em', { ascending: false }));
    return signSessoes(lidos((data ?? []).map(mapRow)));
  },

  async getById(id: string): Promise<FotoSessaoModel | null> {
    const data = await unwrap(supabase.from('fotos_sessoes').select(SELECT).eq('id', id).maybeSingle());
    if (!data) return null;
    const [sessao] = await signSessoes(lidos([mapRow(data)]));
    return sessao;
  },

  async createSessao(input: FotoSessaoInput): Promise<FotoSessaoModel> {
    const data = await unwrap(supabase
      .from('fotos_sessoes')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        profissional_id: input.profissionalId ?? null,
        agendamento_id: input.agendamentoId ?? null,
        titulo: input.titulo,
        descricao: input.descricao ?? null,
        regiao: input.regiao ?? null,
        data_sessao: input.dataSessao ?? null,
      })
      .select(SELECT)
      .single());
    return mapRow(data);
  },

  async updateSessao(
    id: string,
    patch: Partial<Pick<FotoSessaoInput, 'titulo' | 'descricao' | 'regiao' | 'dataSessao' | 'agendamentoId'>>,
  ): Promise<void> {
    const row: TablesUpdate<'fotos_sessoes'> = {};
    if (patch.titulo !== undefined) row.titulo = patch.titulo;
    if (patch.descricao !== undefined) row.descricao = patch.descricao;
    if (patch.regiao !== undefined) row.regiao = patch.regiao;
    if (patch.dataSessao !== undefined) row.data_sessao = patch.dataSessao;
    if (patch.agendamentoId !== undefined) row.agendamento_id = patch.agendamentoId;
    await unwrap(supabase.from('fotos_sessoes').update(row).eq('id', id));
  },

  /** Comprime, sobe ao bucket privado e registra o arquivo na sessão. Retorna a foto com URL assinada. */
  async uploadFoto(args: {
    sessao: Pick<FotoSessaoModel, 'id' | 'clinicaId' | 'clienteId'>;
    file: File;
    momento: FotoMomento;
    legenda?: string | null;
    ordem?: number;
  }): Promise<FotoArquivoModel> {
    const { sessao, file, momento } = args;
    const blob = await compressImage(file);
    const filename = `${momento}-${crypto.randomUUID()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
    const path = `${sessao.clinicaId}/${sessao.clienteId}/${sessao.id}/${filename}`;

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, {
      cacheControl: CACHE_UPLOAD,
      contentType: blob.type,
      upsert: false,
    });
    if (upErr) throw upErr;

    const { data, error } = await supabase
      .from('fotos_arquivos')
      .insert({
        sessao_id: sessao.id,
        momento,
        storage_path: path,
        legenda: args.legenda ?? null,
        ordem: args.ordem ?? 0,
      })
      .select('*')
      .single();
    if (error) {
      // rollback do storage para não deixar arquivo órfão
      await supabase.storage.from(BUCKET).remove([path]);
      throw AppError.de(error);
    }

    const arquivo = mapArquivo(data);
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGN_TTL);
    arquivo.url = signed?.signedUrl ?? null;
    return arquivo;
  },

  async removeFoto(arquivo: Pick<FotoArquivoModel, 'id' | 'storagePath'>): Promise<void> {
    await unwrap(supabase.from('fotos_arquivos').delete().eq('id', arquivo.id));
    await supabase.storage.from(BUCKET).remove([arquivo.storagePath]);
  },

  async removeSessao(sessao: Pick<FotoSessaoModel, 'id' | 'arquivos'>): Promise<void> {
    const paths = (sessao.arquivos ?? []).map((a) => a.storagePath);
    // Primeiro o registro: se o banco recusar, as fotos continuam no lugar.
    await unwrap(supabase.from('fotos_sessoes').delete().eq('id', sessao.id));
    if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths);
  },
};
