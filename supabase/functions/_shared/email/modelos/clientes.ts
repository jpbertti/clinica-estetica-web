// ============================================================================
// E-mails para as CLIENTES das clínicas. O remetente leva o nome da clínica
// ("Espaço Bella via Lembrê") e a resposta vai para o e-mail dela.
// ============================================================================
import { dataHoraBR, diaMesBR, linhaSe, valorBR, type Conteudo } from '../layout.ts';
import type { Campo } from './campos.ts';

export const MODELOS_CLIENTES = ['agendamento_confirmado', 'recibo'] as const;
export type ModeloCliente = (typeof MODELOS_CLIENTES)[number];

export interface DadosClientes {
  agendamento_confirmado: {
    nomeCliente: string;
    clinica: string;
    servico: string;
    profissional?: string;
    inicio: string;
    endereco?: string;
    linkAgendamentos: string;
  };
  /** Não é nota fiscal. */
  recibo: {
    nomeCliente: string;
    clinica: string;
    descricao: string;
    valor: number;
    pagoEm: string;
    formaPagamento?: string;
    linkRecibo?: string;
  };
}

export const CAMPOS_CLIENTES: { [M in ModeloCliente]: { [K in keyof DadosClientes[M]]-?: Campo } } = {
  agendamento_confirmado: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    servico: { tipo: 'texto' },
    profissional: { tipo: 'texto', opcional: true },
    inicio: { tipo: 'dataHora' },
    endereco: { tipo: 'texto', opcional: true },
    linkAgendamentos: { tipo: 'link' },
  },
  recibo: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    descricao: { tipo: 'texto' },
    valor: { tipo: 'valor' },
    pagoEm: { tipo: 'dataHora' },
    formaPagamento: { tipo: 'texto', opcional: true },
    linkRecibo: { tipo: 'link', opcional: true },
  },
};

const rodape = (clinica: string) => `Você recebeu este e-mail porque tem um cadastro em ${clinica}.`;

export const CONTEUDO_CLIENTES: { [M in ModeloCliente]: (d: DadosClientes[M]) => Conteudo } = {
  // Sai quando a clínica confirma e quando a própria cliente confirma pelo lembrete.
  agendamento_confirmado: (d) => ({
    assunto: `Agendamento confirmado: ${d.servico} em ${diaMesBR(d.inicio)}`,
    resumo: `${d.clinica}, ${dataHoraBR(d.inicio)}.`,
    titulo: 'Seu horário está confirmado',
    paragrafos: [`Olá, ${d.nomeCliente}! O seu agendamento está confirmado.`],
    detalhes: [
      ['Serviço', d.servico],
      ['Data e hora', dataHoraBR(d.inicio)],
      ['Clínica', d.clinica],
      ...linhaSe('Profissional', d.profissional),
      ...linhaSe('Endereço', d.endereco),
    ],
    botao: { texto: 'Ver meus agendamentos', link: d.linkAgendamentos },
    observacoes: ['Se precisar remarcar ou cancelar, use o botão acima ou fale com a clínica.'],
    rodape: rodape(d.clinica),
  }),

  recibo: (d) => ({
    assunto: `Recibo de pagamento: ${d.clinica}`,
    resumo: `${valorBR(d.valor)} em ${dataHoraBR(d.pagoEm)}.`,
    titulo: 'Pagamento recebido',
    paragrafos: [`Olá, ${d.nomeCliente}! O seu pagamento foi registrado. Guarde este e-mail como recibo.`],
    detalhes: [
      ['Clínica', d.clinica],
      ['Descrição', d.descricao],
      ['Valor', valorBR(d.valor)],
      ['Data e hora', dataHoraBR(d.pagoEm)],
      ...linhaSe('Forma de pagamento', d.formaPagamento),
    ],
    ...(d.linkRecibo ? { botao: { texto: 'Ver recibo', link: d.linkRecibo } } : {}),
    observacoes: ['Este recibo não substitui a nota fiscal.'],
    rodape: rodape(d.clinica),
  }),
};
