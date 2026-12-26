import { supabase } from '@/lib/supabase';
import type { Tables, TablesUpdate } from '@/types/database';
import type { ClinicaAcesso, ClinicaModel, ClinicaPapel } from '@/types/models';
import { unwrap } from '@/lib/appError';

type ClinicaLinha = Pick<
  Tables<'clinicas'>,
  | 'id'
  | 'nome_comercial'
  | 'slug'
  | 'endereco'
  | 'cidade'
  | 'uf'
  | 'telefone'
  | 'whatsapp'
  | 'email_contato'
  | 'descricao'
  | 'logo_url'
  | 'capa_url'
  | 'ativo'
  | 'criado_em'
>;

const mapClinica = (row: ClinicaLinha): ClinicaModel => ({
  id: row.id,
  nomeComercial: row.nome_comercial,
  slug: row.slug,
  endereco: row.endereco,
  cidade: row.cidade,
  uf: row.uf,
  telefone: row.telefone,
  whatsapp: row.whatsapp,
  emailContato: row.email_contato,
  descricao: row.descricao,
  logoUrl: row.logo_url,
  capaUrl: row.capa_url,
  ativo: row.ativo ?? true,
  criadoEm: row.criado_em,
});

// Colunas públicas de `clinicas` (o CPF/CNPJ não é legível pelo app).
const CLINICA_COLS =
  'id, nome_comercial, slug, endereco, cidade, uf, telefone, whatsapp, email_contato, descricao, logo_url, capa_url, ativo, criado_em';

// Visitas (pessoa:clínica) já gravadas nesta sessão do app.
const visitasRegistradas = new Set<string>();

export const clinicasRepo = {
  /** Taxas e desconto máximo — só membros da clínica (RPC; não é público). */
  async getConfigFinanceira(clinicaId: string): Promise<{
    taxaDebito: number;
    taxaCredito: number;
    taxaCreditoParcelado: number;
    taxaPix: number;
    descontoMaximoPercentual: number;
  } | null> {
    const data = await unwrap(supabase.rpc('config_financeira', { p_clinica: clinicaId }));
    const r = Array.isArray(data) ? data[0] : data;
    if (!r) return null;
    return {
      taxaDebito: Number(r.taxa_debito ?? 0),
      taxaCredito: Number(r.taxa_credito ?? 0),
      taxaCreditoParcelado: Number(r.taxa_credito_parcelado ?? 0),
      taxaPix: Number(r.taxa_pix ?? 0),
      descontoMaximoPercentual: Number(r.desconto_maximo_percentual ?? 100),
    };
  },

  /** Lista todas as clínicas ATIVAS (público — usado na home dos clientes).
   *  O endereço/cidade/uf exibidos vêm de `configuracoes_clinica` (fonte que o
   *  admin edita); cai pro valor de `clinicas` quando ainda não configurado. */
  /**
   * Nota (média e total das avaliações) e nomes dos serviços de cada clínica
   * ativa, para a lista pública. Só números: as avaliações em si seguem privadas.
   */
  async vitrine(): Promise<Record<string, { nota: number | null; avaliacoes: number; servicos: string }>> {
    const data = await unwrap(supabase.rpc('clinicas_vitrine'));
    const mapa: Record<string, { nota: number | null; avaliacoes: number; servicos: string }> = {};
    for (const r of data ?? []) {
      mapa[r.clinica_id] = {
        nota: r.nota_media == null ? null : Number(r.nota_media),
        avaliacoes: r.total_avaliacoes ?? 0,
        servicos: r.servicos ?? '',
      };
    }
    return mapa;
  },

  /** Ids das clínicas que a pessoa logada favoritou. */
  async favoritas(): Promise<string[]> {
    const data = await unwrap(supabase.from('clinicas_favoritas').select('clinica_id'));
    return (data ?? []).map((r) => r.clinica_id);
  },

  /** Marca ou desmarca a clínica como favorita da pessoa logada. */
  async favoritar(clinicaId: string, favorita: boolean): Promise<void> {
    if (favorita) {
      await unwrap(supabase.from('clinicas_favoritas').upsert({ clinica_id: clinicaId }, { ignoreDuplicates: true }));
    } else {
      await unwrap(supabase.from('clinicas_favoritas').delete().eq('clinica_id', clinicaId));
    }
  },

  /**
   * Marca que a pessoa logada abriu a página da clínica (entra nas promoções
   * dela). Uma vez por pessoa e clínica a cada sessão do app; falha não
   * atrapalha a tela.
   */
  async registrarVisita(userId: string, clinicaId: string): Promise<void> {
    const chave = `${userId}:${clinicaId}`;
    if (visitasRegistradas.has(chave)) return;
    visitasRegistradas.add(chave);
    try {
      await unwrap(supabase.rpc('registrar_visita_clinica', { p_clinica_id: clinicaId }));
    } catch {
      visitasRegistradas.delete(chave);
    }
  },

  async listAtivas(): Promise<ClinicaModel[]> {
    const data = await unwrap(supabase
      .from('clinicas')
      .select(`${CLINICA_COLS}, configuracoes_clinica(endereco, rua, numero, bairro, cidade, uf, logo_url)`)
      .eq('ativo', true)
      .order('nome_comercial'));
    return (data ?? []).map((row) => {
      const cfg = Array.isArray(row.configuracoes_clinica)
        ? row.configuracoes_clinica[0]
        : row.configuracoes_clinica;
      const c = mapClinica(row);
      // A foto que o admin define fica em `configuracoes_clinica.logo_url`
      // (mesma fonte exibida na tela de Serviços). Usamos ela como imagem do
      // card da home; cai pros valores de `clinicas` quando não configurada.
      const fotoAdmin = cfg?.logo_url ?? null;
      return {
        ...c,
        endereco: cfg?.endereco ?? c.endereco,
        rua: cfg?.rua ?? null,
        numero: cfg?.numero ?? null,
        bairro: cfg?.bairro ?? null,
        cidade: cfg?.cidade ?? c.cidade,
        uf: cfg?.uf ?? c.uf,
        capaUrl: fotoAdmin ?? c.capaUrl,
        logoUrl: fotoAdmin ?? c.logoUrl,
      };
    });
  },

  /** Lista TODAS as clínicas (uso super-admin). */
  async listAll(): Promise<ClinicaModel[]> {
    const data = await unwrap(supabase
      .from('clinicas')
      .select(CLINICA_COLS)
      .order('nome_comercial'));
    return (data ?? []).map(mapClinica);
  },

  async getBySlug(slug: string): Promise<ClinicaModel | null> {
    const data = await unwrap(supabase
      .from('clinicas')
      .select(CLINICA_COLS)
      .eq('slug', slug)
      .maybeSingle());
    return data ? mapClinica(data) : null;
  },

  async getById(id: string): Promise<ClinicaModel | null> {
    const data = await unwrap(supabase
      .from('clinicas')
      .select(CLINICA_COLS)
      .eq('id', id)
      .maybeSingle());
    return data ? mapClinica(data) : null;
  },

  /** CRUD restrito a super-admin pela RLS. */
  async create(input: Omit<ClinicaModel, 'id' | 'criadoEm'>): Promise<ClinicaModel> {
    const payload = {
      nome_comercial: input.nomeComercial,
      slug: input.slug,
      endereco: input.endereco ?? null,
      cidade: input.cidade ?? null,
      uf: input.uf ?? null,
      telefone: input.telefone ?? null,
      whatsapp: input.whatsapp ?? null,
      email_contato: input.emailContato ?? null,
      descricao: input.descricao ?? null,
      logo_url: input.logoUrl ?? null,
      capa_url: input.capaUrl ?? null,
      ativo: input.ativo,
    };
    const data = await unwrap(supabase
      .from('clinicas')
      .insert(payload)
      .select(CLINICA_COLS)
      .single());
    return mapClinica(data);
  },

  /** Super admin: teste grátis da clínica que ainda não tem assinatura (T-16). Devolve até quando vai. */
  async iniciarTeste(clinicaId: string, planoId: string, dias: number): Promise<string> {
    return unwrap(supabase.rpc('super_iniciar_teste', { p_clinica: clinicaId, p_plano: planoId, p_dias: dias }));
  },

  async update(id: string, input: Partial<ClinicaModel>) {
    const payload: TablesUpdate<'clinicas'> = {};
    if (input.nomeComercial !== undefined) payload.nome_comercial = input.nomeComercial;
    if (input.slug !== undefined) payload.slug = input.slug;
    if (input.endereco !== undefined) payload.endereco = input.endereco;
    if (input.cidade !== undefined) payload.cidade = input.cidade;
    if (input.uf !== undefined) payload.uf = input.uf;
    if (input.telefone !== undefined) payload.telefone = input.telefone;
    if (input.whatsapp !== undefined) payload.whatsapp = input.whatsapp;
    if (input.emailContato !== undefined) payload.email_contato = input.emailContato;
    if (input.descricao !== undefined) payload.descricao = input.descricao;
    if (input.logoUrl !== undefined) payload.logo_url = input.logoUrl;
    if (input.capaUrl !== undefined) payload.capa_url = input.capaUrl;
    if (input.ativo !== undefined) payload.ativo = input.ativo;
    payload.atualizado_em = new Date().toISOString();
    await unwrap(supabase.from('clinicas').update(payload).eq('id', id));
  },

  /** Lista os vínculos (clínicas + papel) de um profissional/admin. */
  async listAcessosOf(userId: string): Promise<ClinicaAcesso[]> {
    const data = await unwrap(supabase
      .from('profissional_clinicas')
      .select('papel, clinica:clinica_id(id, slug, nome_comercial, logo_url)')
      .eq('profissional_id', userId)
      .eq('ativo', true));
    return (data ?? [])
      .map((r) => {
        const c = r.clinica;
        if (!c) return null;
        return {
          clinicaId: c.id,
          slug: c.slug,
          nome: c.nome_comercial,
          logoUrl: c.logo_url ?? null,
          papel: r.papel as ClinicaPapel,
        };
      })
      .filter((x): x is ClinicaAcesso => !!x);
  },

  /** Vincula um perfil a uma clínica com um papel (super-admin/admin da clínica).
   *  Também alinha `perfis.tipo` com o papel — sem rebaixar super_admin nem
   *  rebaixar admin pra profissional dentro de outra clínica.
   */
  async linkProfessional(input: {
    profissionalId: string;
    clinicaId: string;
    papel: ClinicaPapel;
  }) {
    await unwrap(supabase
      .from('profissional_clinicas')
      .upsert(
        {
          profissional_id: input.profissionalId,
          clinica_id: input.clinicaId,
          papel: input.papel,
          ativo: true,
        },
        { onConflict: 'profissional_id,clinica_id' }
      ));

    // perfis.tipo é sincronizado no banco pelo trigger trg_sync_tipo_por_vinculo
    // (o app não pode mais alterar o próprio papel nem o de outros).
  },

  async unlinkProfessional(profissionalId: string, clinicaId: string) {
    await unwrap(supabase
      .from('profissional_clinicas')
      .update({ ativo: false })
      .eq('profissional_id', profissionalId)
      .eq('clinica_id', clinicaId));
  },

  /**
   * Super admin: desliga a verificação em duas etapas de alguém que perdeu o
   * celular. Devolve quantos fatores foram apagados (0 = não tinha).
   */
  async removerDoisFatores(usuarioId: string): Promise<number> {
    return (await unwrap(supabase.rpc('super_remover_2fa', { p_usuario: usuarioId }))) ?? 0;
  },

  /** Lista vínculos de profissionais/admins/parceiros de uma clínica. */
  async listMembersOf(clinicaId: string): Promise<
    Array<{
      profissionalId: string;
      nome: string;
      email: string;
      papel: ClinicaPapel;
      avatarUrl: string | null;
    }>
  > {
    const data = await unwrap(supabase
      .from('profissional_clinicas')
      .select('papel, profissional:perfis!profissional_id(id, nome_completo, email, avatar_url)')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true));
    return (data ?? [])
      .map((r) => {
        const p = r.profissional;
        if (!p) return null;
        return {
          profissionalId: p.id,
          nome: p.nome_completo,
          email: p.email ?? '',
          avatarUrl: p.avatar_url ?? null,
          papel: r.papel as ClinicaPapel,
        };
      })
      .filter(
        (x): x is {
          profissionalId: string;
          nome: string;
          email: string;
          papel: ClinicaPapel;
          avatarUrl: string | null;
        } => !!x
      );
  },

  /** Busca perfil por e-mail (para vincular usuário existente a uma clínica). */
  async findProfileByEmail(email: string): Promise<{
    id: string;
    nome: string;
    email: string;
    tipo: string;
    avatarUrl: string | null;
  } | null> {
    const data = await unwrap(supabase
      .from('perfis')
      .select('id, nome_completo, email, tipo, avatar_url')
      .ilike('email', email.trim())
      .maybeSingle());
    if (!data) return null;
    return {
      id: data.id,
      nome: data.nome_completo,
      email: data.email,
      tipo: data.tipo,
      avatarUrl: data.avatar_url ?? null,
    };
  },
};
