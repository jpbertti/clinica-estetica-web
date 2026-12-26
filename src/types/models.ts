import { parseData } from '@/utils/format';

// Type definitions mirroring the Flutter models in
// app_clinica_estetica/lib/core/data/models/*.dart
// Field names use camelCase in TS but map to snake_case columns in Supabase.

export type UserType =
  | 'cliente'
  | 'profissional'
  | 'admin'
  | 'super_admin'
  /** @deprecated valor legado pré multi-clínica; ainda aceito em comparações. */
  | 'administrador';

export type ClinicaPapel = 'admin' | 'profissional' | 'parceiro';

export interface ClinicaModel {
  id: string;
  nomeComercial: string;
  slug: string;
  endereco?: string | null;
  /** Partes do endereço (configuracoes_clinica), quando o admin preencheu. */
  rua?: string | null;
  numero?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  emailContato?: string | null;
  descricao?: string | null;
  logoUrl?: string | null;
  capaUrl?: string | null;
  ativo: boolean;
  criadoEm?: string | null;
}

/** Acesso de um usuário (profissional/admin) a uma clínica. */
export interface ClinicaAcesso {
  clinicaId: string;
  slug: string;
  nome: string;
  logoUrl: string | null;
  papel: ClinicaPapel;
}

export interface PlanoModel {
  id: string;
  nome: string;
  descricao: string | null;
  precoMensal: number;
  /** Preço "de" (cheio) para exibir promoção riscada. null = sem promoção. */
  precoOriginal: number | null;
  maxProfissionais: number | null;
  maxAdmins: number | null;
  maxClientesAtivos: number | null;
  recursos: string[];
  ordem: number;
  ativo: boolean;
}

export type AssinaturaStatus = 'trial' | 'ativa' | 'inadimplente' | 'cancelada' | 'expirada';
export type CicloCobranca = 'mensal' | 'semestral' | 'anual';
export type FormaAssinatura = 'cartao' | 'pix' | 'boleto';

export interface AssinaturaModel {
  id: string;
  clinicaId: string;
  planoId: string;
  planoNome?: string;
  status: AssinaturaStatus;
  ciclo: CicloCobranca | null;
  formaPagamento: FormaAssinatura | null;
  trialAte: string | null;
  dataInicio: string;
  proximoVencimento: string | null;
  bloqueioEm: string | null;
  valorPagoUltimo: number | null;
  /** Cartão salvo (só exibição). */
  cardBrand: string | null;
  cardLast4: string | null;
  cardExp: string | null;
  /** Período pago em parcelas no cartão: é uma compra só e não renova sozinha. */
  parcelado: boolean;
}

/** Preço de um plano para um ciclo (fonte única — planos_precos_ciclo). */
export interface PlanoPrecoCicloModel {
  planoId: string;
  ciclo: CicloCobranca;
  precoMensal: number;
  precoMensalOriginal: number | null;
}

export type FaturaStatus = 'pendente' | 'pago' | 'vencido' | 'cancelado' | 'estornado';

export interface AssinaturaFaturaModel {
  id: string;
  clinicaId: string;
  descricao: string | null;
  valor: number;
  status: FaturaStatus;
  vencimento: string | null;
  pagoEm: string | null;
  formaPagamento: string | null;
  pixPayload: string | null;
  urlFatura: string | null;
  criadoEm: string;
}

/* ===== Cupons de desconto (mensalidade) ===== */
export type CupomTipo = 'percentual' | 'reais';
export interface CupomModel {
  id: string;
  codigo: string;
  tipo: CupomTipo;
  valor: number;
  descricao: string | null;
  ativo: boolean;
  validade: string | null;
  maxUsos: number | null;
  usos: number;
  /** Em quantas cobranças o desconto vale. null = todas. */
  duracaoCobrancas: number | null;
  /** Planos em que vale. null = todos. */
  planosIds: string[] | null;
  /** Ciclos em que vale. null = todos. */
  ciclos: CicloCobranca[] | null;
  criadoEm: string;
}

/* ===== Super admin — dashboard da plataforma ===== */
export interface SuperAdminClinicaRow {
  id: string;
  nome: string;
  ativo: boolean;
  plano: string | null;
  status: AssinaturaStatus | null;
  ciclo: CicloCobranca | null;
  trialAte: string | null;
  proximoVencimento: string | null;
  valorMensal: number;
  faturamento: number;
  profissionais: number;
  clientes: number;
}

/** Cliente da plataforma (super admin) — perfis.tipo='cliente' + agregados. */
export interface SuperAdminClienteRow {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  cpf: string | null;
  ativo: boolean;
  avatarUrl: string | null;
  criadoEm: string;
  ultimoLogin: string | null;
  totalAgendamentos: number;
  clinicasDistintas: number;
  ultimoAgendamento: string | null;
  totalGasto: number;
}

export interface SuperAdminDashboard {
  kpis: {
    clinicasTotal: number;
    clinicasAtivas: number;
    clientesTotal: number;
    profissionaisTotal: number;
    adminsTotal: number;
    mrr: number;
    faturamentoPeriodo: number;
    inadimplentesValor: number;
    assinaturas: {
      trial: number;
      ativa: number;
      inadimplente: number;
      cancelada: number;
      expirada: number;
    };
  };
  serie: { mes: string; novasClinicas: number; faturamento: number }[];
  clinicas: SuperAdminClinicaRow[];
}

/* ===== Fidelidade (pontos + recompensas) ===== */
export type FidelidadeRecompensaTipo =
  | 'desconto_percentual'
  | 'credito_reais'
  | 'servico_gratis'
  | 'produto_gratis'
  | 'brinde';

export interface FidelidadeConfigModel {
  clinicaId: string;
  ativo: boolean;
  pontosPorReal: number;
  pontosPorAtendimento: number;
  incluiProdutos: boolean;
  incluiPacotes: boolean;
}

export interface FidelidadeRecompensaModel {
  id: string;
  clinicaId?: string;
  titulo: string;
  descricao: string | null;
  pontosCusto: number;
  tipo: FidelidadeRecompensaTipo;
  valor: number | null;
  servicoId: string | null;
  produtoId: string | null;
  ativo: boolean;
  ordem: number;
}

export interface FidelidadeTransacaoModel {
  id: string;
  pontos: number;
  tipo: 'ganho' | 'resgate' | 'ajuste';
  origem: string;
  descricao: string | null;
  criadoEm: string;
}

/** Benefício retornado pelo resgate (RPC) para a UI aplicar o desconto. */
export interface FidelidadeResgateResultado {
  tipo: FidelidadeRecompensaTipo;
  valor: number | null;
  servicoId: string | null;
  produtoId: string | null;
  titulo: string;
  pontosCusto: number;
}

export interface ProfileModel {
  id: string;
  nomeCompleto: string;
  email: string;
  telefone?: string | null;
  tipo: UserType;
  cargo?: string | null;
  avatarUrl?: string | null;
  criadoEm?: string | null;
  /** AAAA-MM-DD (item 12.3). Opcional. */
  dataNascimento?: string | null;
}

export interface ProfessionalModel extends ProfileModel {
  comissaoProdutosPercentual?: number | null;
  comissaoAgendamentosPercentual?: number | null;
  observacoesInternas?: string | null;
  ativo?: boolean;
  /** Admin que também atende nesta clínica (aparece na agenda e na reserva). */
  atende?: boolean;
}

export type AppointmentStatus =
  | 'pendente'
  | 'confirmado'
  | 'cancelado'
  | 'concluido'
  | 'no_show'
  | 'ausente';

export type FormaPagamento =
  | 'dinheiro'
  | 'pix'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'convenio';

export interface AppointmentModel {
  id: string;
  /** FK para a clínica em que o agendamento ocorre. */
  clinicaId?: string;
  /** Nome comercial da clínica — preenchido quando o repo faz join com `clinicas`. */
  clinicaNome?: string;
  clienteId: string;
  profissionalId: string;
  servicoId: string;
  dataHora: string; // ISO
  status: AppointmentStatus;
  observacoes?: string | null;
  criadoEm?: string | null;

  // Joined display fields
  clienteNome?: string | null;
  clienteAvatar?: string | null;
  profissionalNome?: string | null;
  profissionalAvatar?: string | null;
  profissionalCargo?: string | null;
  servicoNome?: string | null;
  servicoImagem?: string | null;
  servicoDuracao?: number | null;
  servicoPreco?: number | null;

  // Valor total cobrado neste agendamento (snapshot do preço)
  valorTotal?: number | null;

  // Discount tracking
  valorOriginal?: number | null;
  descontoValor?: number | null;
  descontoMotivo?: string | null;
  descontoTipo?: string | null;
  descontoAplicadoPor?: string | null;
  descontoAplicadoEm?: string | null;

  // Payment tracking
  pago?: boolean | null;
  valorPago?: number | null;
  pagamentoTipo?: 'total' | 'sinal' | null;
  formaPagamento?: FormaPagamento | string | null;
  parcelas?: number | null;
  convenioNome?: string | null;
  dataPagamento?: string | null;
  caixaId?: string | null;
  valorComissao?: number | null;
  /** Cancelado depois de pago: a clínica precisa reembolsar. */
  reembolsoPendente?: boolean;
  /** Quando a clínica registrou a devolução do atendimento cancelado (T-38). */
  reembolsadoEm?: string | null;
  /** Por que a cliente cancelou pelo app, nas palavras dela (T-26). */
  motivoCancelamento?: string | null;
  /** Presença confirmada (item 13.6): quando e por quem; só o servidor grava. */
  presencaConfirmadaEm?: string | null;
  presencaConfirmadaPor?: 'cliente' | 'clinica' | null;
  /** Quando a clínica foi avisada de que a cliente não confirmou o lembrete. */
  presencaAvisoEm?: string | null;
  /** Quanto entrou pelo pagamento online (só o servidor grava). */
  valorPagoOnline?: number | null;
  /** Sessão de um pacote pago online. */
  pacotePagoOnline?: boolean;

  // Package info
  pacoteContratadoId?: string | null;
  pacoteNome?: string | null;
  sessaoNumero?: number | null;

  /** Concluído e ainda sem evolução registrada (item 11.3; só a agenda preenche). */
  evolucaoPendente?: boolean;
  /** Faltas da cliente nos últimos 12 meses (item 13.2; só a agenda preenche). */
  faltasCliente?: number;
}

export interface ServiceModel {
  id: string;
  nome: string;
  descricao?: string | null;
  preco: number;
  duracaoMinutos: number;
  categoriaId?: string | null;
  categoriaNome?: string | null;
  imagemUrl?: string | null;
  ativo: boolean;
  precoPromocional?: number | null;
  dataInicioPromocao?: string | null;
  dataFimPromocao?: string | null;
  /** Em quantos dias a cliente deve voltar (12.1); null = sem retorno. */
  retornoDias?: number | null;
}

/** Promoção valendo agora: preço menor, já começou e não passou do dia do fim. */
export const isPromoVigente = (
  preco: number,
  promo: number | null | undefined,
  inicio: string | null | undefined,
  fim: string | null | undefined,
  now = new Date(),
): boolean => {
  if (promo == null || promo >= preco) return false;
  // Data pura ("2026-12-31") é o dia no Brasil, não meia-noite UTC (que cairia no dia anterior).
  if (inicio && parseData(inicio) > now) return false;
  if (fim) {
    const end = new Date(parseData(fim));
    end.setHours(23, 59, 59, 999);
    if (end < now) return false;
  }
  return true;
};

export const isServicePromo = (s: ServiceModel, now = new Date()): boolean =>
  isPromoVigente(s.preco, s.precoPromocional, s.dataInicioPromocao, s.dataFimPromocao, now);

export interface PacoteTemplateModel {
  id: string;
  titulo: string;
  descricao?: string | null;
  valorTotal: number;
  quantidadeSessoes: number;
  imagemUrl?: string | null;
  categoriaId?: string | null;
  servicos: { servicoId: string; quantidade: number; nome?: string }[];
  ativo: boolean;
  comissaoPercentual?: number | null;
  precoPromocional?: number | null;
  dataInicioPromocao?: string | null;
  dataFimPromocao?: string | null;
}

/** O que a tela de receber pagamento manda para o banco (receber_atendimento e receber_pacote). */
export interface PagamentoRecebido {
  valor_original: number;
  desconto_valor: number;
  desconto_tipo: 'reais' | 'percentual' | null;
  desconto_motivo: string | null;
  valor_total: number;
  forma_pagamento: FormaPagamento;
  parcelas: number;
  convenio_nome: string | null;
  observacoes: string;
  /** Cupom conferido na tela: entra junto com o pagamento, com os valores do banco. */
  cupom_codigo?: string | null;
  /** Recompensa de fidelidade: os pontos saem junto com o pagamento. */
  recompensa_id?: string | null;
}

export interface PacoteContratadoModel {
  id: string;
  clienteId: string;
  clinicaId?: string | null;
  clinicaSlug?: string | null;
  pacoteTemplateId: string | null;
  profissionalId?: string | null;
  dataContratacao: string;
  criadoEm?: string | null;
  status: 'ativo' | 'concluido' | 'finalizado' | 'cancelado' | 'expirado';
  sessoesSaldo: number;
  sessoesTotais: number;
  sessoesRealizadas?: number;
  valorPago?: number | null;
  comissaoPercentual?: number | null;
  caixaId?: string | null;
  pago?: boolean;
  pagoEm?: string | null;
  /** Pago pelo pagamento online (só o servidor grava). */
  pagoOnline?: boolean;
  /** Sinal pago online, com o restante a receber na clínica (só o servidor grava). */
  valorPagoOnline?: number;
  /** A cliente cancelou depois de pagar e a clínica ainda não devolveu (T-15). */
  reembolsoPendente?: boolean;
  reembolsadoEm?: string | null;
  /** Como a cliente escolheu pagar na contratação. */
  pagamentoEscolha?: 'online' | 'clinica';
  formaPagamento?: string | null;
  parcelas?: number | null;
  dataExpiracao?: string | null;
  template?: PacoteTemplateModel | null;
  profissional?: ProfileModel | null;
}

export interface EvaluationModel {
  id: string;
  agendamentoId: string;
  clienteId: string;
  profissionalId: string;
  nota: number; // 1..5
  comentario?: string | null;
  tags?: string[];
  fotos?: string[];
  criadoEm?: string | null;
  // Joined display fields
  serviceName?: string | null;
  professionalName?: string | null;
  appointmentDate?: string | null;
  clientName?: string | null;
  clientAvatarUrl?: string | null;
}

export interface NotificationModel {
  id: string;
  userId: string;
  clinicaId?: string | null;
  titulo: string;
  mensagem: string;
  tipo?: string | null;
  isLida: boolean;
  dataCriacao: string;
  metadata?: Record<string, unknown> | null;
}

export interface PromotionModel {
  id: string;
  titulo: string;
  subtitulo?: string | null;
  imagemUrl?: string | null;
  servicoId?: string | null;
  pacoteId?: string | null;
  ordem: number;
  ativo: boolean;
  // Populated joins (when available)
  servico?: ServiceModel | null;
  pacote?: PacoteTemplateModel | null;
  /** Clínica da promoção (na lista da cliente, que junta várias clínicas). */
  clinica?: { id: string; slug: string; nome: string } | null;
}

export interface ProductModel {
  id: string;
  nome: string;
  descricao?: string | null;
  precoVenda: number;
  precoCusto?: number | null;
  comissaoPercentual?: number | null;
  estoqueAtual: number;
  estoqueMinimo: number;
  imagemUrl?: string | null;
  ativo: boolean;
  dataVencimento?: string | null;
  codigoBarras?: string | null;
  precoPromocional?: number | null;
  dataInicioPromocao?: string | null;
  dataFimPromocao?: string | null;
}

export const isProductPromo = (p: ProductModel, now = new Date()): boolean =>
  isPromoVigente(p.precoVenda, p.precoPromocional, p.dataInicioPromocao, p.dataFimPromocao, now);

/** Preço que vale na venda agora (o banco usa a mesma regra). */
export const precoVigenteProduto = (p: ProductModel, now = new Date()): number =>
  isProductPromo(p, now) ? Number(p.precoPromocional) : p.precoVenda;

export type CaixaStatus = 'aberto' | 'fechado';

export interface CaixaModel {
  id: string;
  saldoInicial: number;
  saldoFinalReal?: number | null;
  abertoPor: string;
  abertoPorNome?: string | null;
  abertoEm: string;
  fechadoEm?: string | null;
  status: CaixaStatus;
  observacoes?: string | null;
}

export interface AdminLogModel {
  id: string;
  adminId: string;
  acao: string;
  descricao?: string | null;
  timestamp: string;
}

export type FichaAnamneseTipo = 'facial' | 'corporal';

/** Modelo de ficha personalizável por clínica. `schema` segue a forma de FichaSchema. */
export interface ModeloFichaModel {
  id: string;
  clinicaId: string;
  nome: string;
  descricao?: string | null;
  /** Schema (seções + campos) — validado/normalizado na borda do repositório. */
  schema: unknown;
  ativo: boolean;
  ordem: number;
  /** Dono do modelo (profissional/admin que criou). null = modelo da clínica (legado). */
  criadoPor?: string | null;
  /** Nome do criador (join), para rotular "modelos de outro profissional". */
  criadoPorNome?: string | null;
  /** true = visível a toda a equipe; false = privado (só o dono). */
  compartilhado?: boolean;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
}

export interface ModeloFichaInput {
  clinicaId: string;
  nome: string;
  descricao?: string | null;
  schema: unknown;
  ativo?: boolean;
  ordem?: number;
  compartilhado?: boolean;
}

/** Ficha de anamnese/prontuário, vinculada a um cliente (e opcionalmente a um atendimento). */
/** Respostas da ficha antes de uma alteração. */
export interface FichaVersaoModel {
  id: string;
  respostas: Record<string, unknown>;
  alteradoEm: string;
  alteradoPorNome: string | null;
}

export interface FichaAnamneseModel {
  id: string;
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  /** Rótulo do tipo/modelo (livre — deriva do modelo). */
  tipo: string;
  modeloId?: string | null;
  modeloNome?: string | null;
  /** Snapshot do schema usado no preenchimento (integridade ao editar o modelo). */
  schemaSnapshot?: unknown;
  schemaVersao: number;
  /** Respostas das seções de auto-relato (preenchíveis pelo cliente). */
  respostasCliente: Record<string, unknown>;
  /** Respostas da avaliação técnica (só equipe da clínica). */
  respostasProfissional: Record<string, unknown>;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
  // Joined display fields
  profissionalNome?: string | null;
  servicoNome?: string | null;
  dataHora?: string | null;
}

export interface FichaAnamneseInput {
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  tipo: string;
  modeloId?: string | null;
  modeloNome?: string | null;
  schemaSnapshot?: unknown;
  schemaVersao: number;
  respostasCliente: Record<string, unknown>;
  respostasProfissional: Record<string, unknown>;
}

/** Modelo de termo de consentimento editável por clínica. */
export interface TermoModeloModel {
  id: string;
  clinicaId: string;
  nome: string;
  descricao?: string | null;
  conteudo: string;
  ativo: boolean;
  ordem: number;
  /** Dono do modelo (profissional/admin que criou). null = modelo da clínica (legado). */
  criadoPor?: string | null;
  /** Nome do criador (join), para rotular "modelos de outro profissional". */
  criadoPorNome?: string | null;
  /** true = visível a toda a equipe; false = privado (só o dono). */
  compartilhado?: boolean;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
}

export interface TermoModeloInput {
  clinicaId: string;
  nome: string;
  descricao?: string | null;
  conteudo: string;
  ativo?: boolean;
  ordem?: number;
  compartilhado?: boolean;
}

/** Termo assinado pelo cliente (imutável). */
export interface TermoAssinadoModel {
  id: string;
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  modeloId?: string | null;
  titulo: string;
  conteudoSnapshot: string;
  assinanteNome: string;
  assinaturaImagem: string;
  assinadoEm: string;
  criadoEm?: string | null;
  /** Termo invalidado pelo admin (não é apagado: fica como prova). */
  invalidadoEm?: string | null;
  motivoInvalidacao?: string | null;
  // Joined display fields
  profissionalNome?: string | null;
  servicoNome?: string | null;
  dataHora?: string | null;
}

export interface TermoAssinadoInput {
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  modeloId?: string | null;
  titulo: string;
  conteudoSnapshot: string;
  assinanteNome: string;
  assinaturaImagem: string;
}

// ── Fotos antes/depois (Fase 2 do prontuário) ──────────────────────────────
export type FotoMomento = 'antes' | 'depois';

/** Uma foto da sessão (marcada antes/depois). Guarda só o path no storage privado;
 *  `url` é a URL assinada temporária preenchida pelo repositório ao listar. */
export interface FotoArquivoModel {
  id: string;
  sessaoId: string;
  momento: FotoMomento;
  storagePath: string;
  legenda?: string | null;
  ordem: number;
  criadoEm?: string | null;
  url?: string | null;
}

/** Sessão (álbum) de fotos antes/depois de um cliente. */
export interface FotoSessaoModel {
  id: string;
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  titulo: string;
  descricao?: string | null;
  regiao?: string | null;
  dataSessao?: string | null;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
  arquivos?: FotoArquivoModel[];
  // Joined display fields
  clienteNome?: string | null;
  profissionalNome?: string | null;
  servicoNome?: string | null;
  dataHora?: string | null;
}

export interface FotoSessaoInput {
  clinicaId: string;
  clienteId: string;
  profissionalId?: string | null;
  agendamentoId?: string | null;
  titulo: string;
  descricao?: string | null;
  regiao?: string | null;
  dataSessao?: string | null;
}

// ── NFS-e (emissão fiscal configurável por clínica) ────────────────────────
export type NfseAmbiente = 'homologacao' | 'producao';
export type NfseStatus = 'pendente' | 'processando' | 'emitida' | 'erro' | 'cancelada';

export interface NfseConfigModel {
  clinicaId: string;
  ativo: boolean;
  provedor: string; // asaas | manual
  ambiente: NfseAmbiente;
  razaoSocial?: string | null;
  cnpj?: string | null;
  inscricaoMunicipal?: string | null;
  regimeTributario?: string | null;
  codigoServico?: string | null;
  aliquotaIss: number;
  descricaoPadrao?: string | null;
  /** O tomador retém o ISS (Asaas). */
  reterIss: boolean;
  /** Id do serviço na lista do Asaas (usa no lugar do código, se houver). */
  servicoMunicipalId?: string | null;
  servicoMunicipalNome?: string | null;
}

// ── Pagamento online (config por clínica — Modelo A) ───────────────────────
export type PagamentoProvedor = 'asaas' | 'pagarme' | 'mercadopago' | 'stripe' | 'manual';
export type PagamentoAmbiente = 'sandbox' | 'producao';

export interface PagamentoConfigModel {
  clinicaId: string;
  ativo: boolean;
  provedor: PagamentoProvedor;
  ambiente: PagamentoAmbiente;
  /** Últimos 4 dígitos da chave de API (a chave fica no Vault). */
  chaveApiFinal?: string | null;
  webhookRegistradoEm?: string | null;
  chavePublica?: string | null;
  aceitaPix: boolean;
  aceitaCartao: boolean;
  permiteSinal: boolean;
  percentualSinal: number;
}

/** Subconjunto não-sensível lido pelo checkout do cliente (via RPC). */
export interface PagamentoConfigPublico {
  ativo: boolean;
  provedor: PagamentoProvedor;
  ambiente: PagamentoAmbiente;
  aceitaPix: boolean;
  aceitaCartao: boolean;
  permiteSinal: boolean;
  percentualSinal: number;
}

// ── Lista de espera ────────────────────────────────────────────────────────
export type WaitlistStatus = 'aguardando' | 'encaixado' | 'cancelado';

export interface WaitlistModel {
  id: string;
  clinicaId: string;
  clienteId: string;
  servicoId?: string | null;
  profissionalId?: string | null;
  preferencia?: string | null;
  /** Dias da semana preferidos (0=Dom … 6=Sáb). */
  diasSemana?: number[];
  /** Intervalo de horário preferido (HH:MM). */
  horaInicio?: string | null;
  horaFim?: string | null;
  observacoes?: string | null;
  status: WaitlistStatus;
  criadoEm?: string | null;
  // joins
  clienteNome?: string | null;
  clienteTelefone?: string | null;
  servicoNome?: string | null;
  profissionalNome?: string | null;
}

export interface WaitlistInput {
  clinicaId: string;
  clienteId: string;
  servicoId?: string | null;
  profissionalId?: string | null;
  preferencia?: string | null;
  diasSemana?: number[];
  horaInicio?: string | null;
  horaFim?: string | null;
  observacoes?: string | null;
  criadoPor?: string | null;
}

export interface NfseNotaModel {
  id: string;
  clinicaId: string;
  agendamentoId?: string | null;
  vendaProdutoId?: string | null;
  clienteId?: string | null;
  descricao?: string | null;
  valor: number;
  status: NfseStatus;
  numero?: string | null;
  codigoVerificacao?: string | null;
  urlPdf?: string | null;
  urlXml?: string | null;
  mensagem?: string | null;
  criadoEm?: string | null;
  // joins
  clienteNome?: string | null;
}

export type LembreteStatus = 'simulado' | 'enviado' | 'falha' | 'sem_telefone' | 'enviando';

/** Configuração de lembretes automáticos por clínica. */
export interface LembretesConfigModel {
  clinicaId: string;
  ativo: boolean;
  /** Horas de antecedência para o envio (1 a 168). */
  antecedenciaHoras: number;
  /** Texto com placeholders: {{cliente}} {{clinica}} {{servico}} {{profissional}} {{data}} {{hora}} */
  templateMensagem: string;
  /** Confirmação inteligente (item 13.6): avisa a clínica quando a cliente não confirma. */
  confirmacaoAtiva: boolean;
  /** Horas para a cliente responder ao lembrete (1 a 48). */
  confirmacaoPrazoHoras: number;
}

/** Registro de um lembrete (tentativa de) enviado — histórico/auditoria. */
export interface LembreteLogModel {
  id: string;
  clinicaId: string;
  agendamentoId: string;
  telefone?: string | null;
  mensagem?: string | null;
  status: LembreteStatus;
  provider: string;
  erro?: string | null;
  criadoEm: string;
}

export interface ClinicConfig {
  nomeComercial: string;
  endereco?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  mapaUrl?: string | null;
  logoUrl?: string | null;
  // Payment fees
  taxaDebito?: number | null;
  taxaCredito?: number | null;
  taxaCreditoParcelado?: number | null;
  taxaPix?: number | null;
}
