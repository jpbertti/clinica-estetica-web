// Partes puras da ficha da cliente (admin e profissional): abas, rótulos e o estado
// da tela (aba, dados carregados e diálogos) num reducer.
import type { CompraCliente } from '@/repositories/products';
import type {
  AppointmentModel,
  EvaluationModel,
  FichaAnamneseModel,
  FotoSessaoModel,
  PacoteContratadoModel,
  ProfileModel,
  TermoAssinadoModel,
} from '@/types/models';
import type { TomStatus } from '@/utils/statusAgendamento';

export type AbaFicha =
  | 'info'
  | 'agendamentos'
  | 'produtos'
  | 'pacotes'
  | 'avaliacoes'
  | 'linha'
  | 'prontuario'
  | 'evolucoes'
  | 'orientacoes'
  | 'termos'
  | 'fotos'
  | 'fidelidade'
  | 'orcamentos'
  | 'links'
  | 'faltas'
  | 'acessos';

/** Atalho (?tab=): as abas de registro clínico (vindo da agenda), os pacotes e os orçamentos (vindo do orçamento). */
const ABAS_CLINICAS: AbaFicha[] = ['linha', 'prontuario', 'evolucoes', 'orientacoes', 'termos', 'fotos', 'pacotes', 'orcamentos', 'links', 'faltas'];
/** Abas do prontuário: só quem atende a cliente e o admin da clínica (P-07). */
export const ABAS_PRONTUARIO: AbaFicha[] = ['linha', 'prontuario', 'evolucoes', 'termos', 'fotos'];
export const abaInicial = (queryTab: string | null): AbaFicha =>
  ABAS_CLINICAS.find((a) => a === queryTab) ?? 'info';

const FORMA_KEY: Record<string, string> = {
  dinheiro: 'formaPagamento.dinheiro',
  pix: 'formaPagamento.pix',
  cartao_credito: 'formaPagamento.cartao_credito',
  cartao_debito: 'formaPagamento.cartao_debito',
  convenio: 'formaPagamento.convenio',
  transferencia: 'formaPagamento.transferencia',
  outro: 'formaPagamento.outro',
};

const STATUS_KEY: Record<string, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  concluido: 'status.concluido',
  cancelado: 'status.cancelado',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};

/** Forma de pagamento traduzida; forma desconhecida aparece como veio. */
export const formaLabel = (t: (k: string) => string, f: string) => (FORMA_KEY[f] ? t(FORMA_KEY[f]) : f);

/** Rótulo de status, traduzido. */
export const statusLabel = (t: (k: string) => string, s: string) => (STATUS_KEY[s] ? t(STATUS_KEY[s]) : s);

/** Pacote: em uso verde, concluído azul, cancelado vermelho (como em Meus pacotes). */
export const situacaoPacote = (s: string): { tom: TomStatus; chave: string } =>
  s === 'cancelado'
    ? { tom: 'error', chave: 'appCliente.pkg.statusCancelled' }
    : s === 'finalizado' || s === 'concluido'
      ? { tom: 'info', chave: 'appCliente.pkg.statusDone' }
      : { tom: 'success', chave: 'appCliente.pkg.statusInUse' };

/** Fração de sessões feitas (0 a 1); pacote sem sessões conta como 0. */
export const progressoPacote = (pkg: Pick<PacoteContratadoModel, 'sessoesTotais' | 'sessoesRealizadas'>) =>
  pkg.sessoesTotais > 0 ? (pkg.sessoesRealizadas ?? 0) / pkg.sessoesTotais : 0;

/* ------------------------------ estado da tela ------------------------------ */

export type ClienteFicha = ProfileModel & { ativo?: boolean };

export interface DadosFicha {
  appointments: AppointmentModel[];
  products: CompraCliente[];
  packages: PacoteContratadoModel[];
  evaluations: EvaluationModel[];
  fichas: FichaAnamneseModel[];
  termos: TermoAssinadoModel[];
  fotos: FotoSessaoModel[];
}

export interface PacoteAberto {
  contrato: PacoteContratadoModel;
  sessoes: AppointmentModel[];
  carregando: boolean;
}

export interface EstadoFicha {
  tab: AbaFicha;
  loading: boolean;
  client: ClienteFicha | null;
  dados: DadosFicha;
  // diálogos
  actionAppt: AppointmentModel | null;
  evaluationDetail: EvaluationModel | null;
  productDetail: CompraCliente | null;
  pacote: PacoteAberto | null;
  payPackage: PacoteContratadoModel | null;
}

export const DADOS_VAZIOS: DadosFicha = {
  appointments: [],
  products: [],
  packages: [],
  evaluations: [],
  fichas: [],
  termos: [],
  fotos: [],
};

export const estadoInicialFicha = (tab: AbaFicha): EstadoFicha => ({
  tab,
  loading: true,
  client: null,
  dados: DADOS_VAZIOS,
  actionAppt: null,
  evaluationDetail: null,
  productDetail: null,
  pacote: null,
  payPackage: null,
});

export type AcaoFicha =
  | { type: 'aba'; tab: AbaFicha }
  | { type: 'carregando' }
  | { type: 'carregado'; client: ClienteFicha | null; dados: DadosFicha }
  /** Falhou: sai do carregando e fica com o que havia. */
  | { type: 'falhou' }
  /** A equipe corrigiu os dados, ou pôs o e-mail que faltava. */
  | { type: 'dadosSalvos'; dados: Partial<Pick<ClienteFicha, 'nomeCompleto' | 'telefone' | 'email'>> }
  | { type: 'acoesAgendamento'; agendamento: AppointmentModel | null }
  | { type: 'avaliacao'; avaliacao: EvaluationModel | null }
  | { type: 'compra'; compra: CompraCliente | null }
  | { type: 'abrirPacote'; contrato: PacoteContratadoModel }
  /** Sessões do pacote aberto; `null` quando a busca falhou. */
  | { type: 'sessoesPacote'; contratoId: string; sessoes: AppointmentModel[] | null }
  | { type: 'fecharPacote' }
  | { type: 'receberPacote'; contrato: PacoteContratadoModel | null }
  /** Pagamento do pacote registrado: fecha o recebimento e o detalhe. */
  | { type: 'pacotePago' };

export function fichaReducer(s: EstadoFicha, a: AcaoFicha): EstadoFicha {
  switch (a.type) {
    case 'aba':
      return { ...s, tab: a.tab };
    case 'carregando':
      return { ...s, loading: true };
    case 'carregado':
      return { ...s, loading: false, client: a.client, dados: a.dados };
    case 'falhou':
      return { ...s, loading: false };
    case 'dadosSalvos':
      return s.client ? { ...s, client: { ...s.client, ...a.dados } } : s;
    case 'acoesAgendamento':
      return { ...s, actionAppt: a.agendamento };
    case 'avaliacao':
      return { ...s, evaluationDetail: a.avaliacao };
    case 'compra':
      return { ...s, productDetail: a.compra };
    case 'abrirPacote':
      return { ...s, pacote: { contrato: a.contrato, sessoes: [], carregando: true } };
    case 'sessoesPacote':
      // Resposta de um pacote que já foi fechado (ou trocado): descarta.
      if (s.pacote?.contrato.id !== a.contratoId) return s;
      return { ...s, pacote: { ...s.pacote, sessoes: a.sessoes ?? s.pacote.sessoes, carregando: false } };
    case 'fecharPacote':
      return { ...s, pacote: null };
    case 'receberPacote':
      return { ...s, payPackage: a.contrato };
    case 'pacotePago':
      return { ...s, payPackage: null, pacote: null };
  }
}
