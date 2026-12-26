// O que as telas passam umas para as outras no `state` da navegação.
import type { AppointmentModel, EvaluationModel, PacoteTemplateModel, PagamentoConfigPublico, ServiceModel } from './models';

/** Agendamento montado na tela de agendar, levado para a de confirmar. */
export interface DadosAgendamento {
  serviceId?: string;
  serviceName?: string;
  pacoteNome?: string;
  procedimentoNome?: string;
  price?: string;
  priceValue?: number;
  serviceImage?: string | null;
  professionalId?: string;
  professional?: string;
  professionalImage?: string | null;
  date: string;
  time: string | null;
  duracaoMinutos?: number;
  pacote?: PacoteTemplateModel | null;
  sessaoNumero?: number;
  contratoId?: string | null;
  clientId?: string | null;
  clientName?: string | null;
  /** Pedido da lista de espera: sai da fila quando o agendamento é criado. */
  esperaId?: string;
  /** Forma escolhida no passo de pagamento (antes da confirmação). */
  formaPagamento?: FormaPagamentoReserva;
}

/** Como a cliente escolheu pagar na reserva: online (Pix ou cartão, logo após confirmar) ou na clínica. */
export type FormaPagamentoReserva = 'online' | 'clinica';

/** O que as telas de pagamento (opções e checkout) precisam do serviço. */
export type DadosCobranca = Pick<DadosAgendamento, 'serviceId' | 'serviceName' | 'price' | 'priceValue'>;

/** State das telas de pagamento. */
export interface EstadoPagamento {
  bookingData?: DadosCobranca;
  appointmentId?: string;
  /** Contrato de pacote (no lugar do agendamento): paga o valor todo. */
  contratoId?: string;
  /** Orçamento aprovado para pagar online (no lugar do agendamento): o sinal ou o total. */
  orcamentoId?: string;
  /** % do sinal do orçamento (sem sinal, só o total). */
  orcamentoSinalPct?: number | null;
  clinicaId?: string;
  payCfg?: PagamentoConfigPublico | null;
  /** Para onde ir depois de pagar (sem isso, a tela de sucesso). */
  successTo?: string;
  /** State levado para o `successTo` (ex.: o pacote e a profissional, para agendar as sessões). */
  successState?: unknown;
  /** Veio da confirmação, onde a cliente já pôde digitar o cupom: aqui só aparece o aplicado. */
  cupomNaConfirmacao?: boolean;
}

/** State da tela de sucesso do agendamento. */
export interface EstadoSucesso {
  paid?: boolean;
  sinal?: boolean;
}

/** State das telas que recebem um agendamento pronto. */
export interface EstadoAgendamento {
  appointment?: AppointmentModel & { evaluation?: EvaluationModel | null };
}

/** State das telas de detalhes de serviço e pacote. */
export interface EstadoServico {
  service?: ServiceModel;
  pacote?: PacoteTemplateModel;
}

/** State do login: para onde voltar depois de entrar. */
export interface EstadoLogin {
  from?: string;
  fromState?: unknown;
  /** Aviso no topo do login (ex.: "Para acessar esse conteúdo, faça login."). */
  aviso?: string;
}
