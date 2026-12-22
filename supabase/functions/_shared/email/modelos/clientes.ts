// ============================================================================
// E-mails para as CLIENTES das clínicas. O remetente leva o nome da clínica
// ("Espaço Bella via Lembrê") e a resposta vai para o e-mail dela; sem clínica
// nos dados (boas_vindas_conta), sai em nome do Lembrê.
// ============================================================================
import { dataBR, dataHoraBR, diaMesBR, linhaSe, valorBR, type Conteudo } from '../layout.ts';
import type { Campo } from './campos.ts';

export const MODELOS_CLIENTES = [
  'boas_vindas_conta',
  'boas_vindas_cliente',
  'agendamento_confirmado',
  'agendamento_reagendado',
  'recibo',
  'retorno_procedimento',
  'sentimos_sua_falta',
  'orcamento_enviado',
  'orcamento_vencendo',
  'parabens_aniversario',
  'orientacoes_pos',
  'avaliacao_lembrete',
] as const;
export type ModeloCliente = (typeof MODELOS_CLIENTES)[number];

export interface DadosClientes {
  /** A cliente criou a conta sozinha, pelo app: apresenta o Lembrê. */
  boas_vindas_conta: {
    nome: string;
    linkClinicas: string;
  };
  /**
   * A cliente passou a ser cliente da clínica. Com `linkCriarSenha` (a equipe
   * cadastrou; a conta nasce sem confirmação), o botão abre a tela de criar a
   * senha.
   */
  boas_vindas_cliente: {
    nomeCliente: string;
    clinica: string;
    endereco?: string;
    linkAgendar: string;
    linkCriarSenha?: string;
  };
  agendamento_confirmado: {
    nomeCliente: string;
    clinica: string;
    servico: string;
    profissional?: string;
    inicio: string;
    endereco?: string;
    linkAgendamentos: string;
  };
  /** O horário mudou (pela clínica ou pela cliente): a data anterior e a nova. */
  agendamento_reagendado: {
    nomeCliente: string;
    clinica: string;
    servico: string;
    profissional?: string;
    anterior: string;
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
  /** Está na hora do retorno do serviço (12.1). */
  retorno_procedimento: {
    nomeCliente: string;
    clinica: string;
    servico: string;
    feitoEm: string;
    retornoDias: number;
    linkAgendar: string;
    linkParar: string;
  };
  /** A clínica sente falta da cliente (12.2). */
  sentimos_sua_falta: {
    nomeCliente: string;
    clinica: string;
    ultimaVisita: string;
    linkAgendar: string;
    linkParar: string;
  };
  /** A clínica mandou um orçamento; o link abre sem login (11.2). */
  orcamento_enviado: {
    nomeCliente: string;
    clinica: string;
    profissional?: string;
    total: number;
    /** AAAA-MM-DD. */
    validade: string;
    sinalPercentual?: number;
    linkOrcamento: string;
  };
  /**
   * Lembrete do cron: o orçamento vence em até 2 dias (11.2, PR C3). Com
   * `pagarOnline`, a cliente já aprovou e falta o pagamento online (o sinal ou,
   * sem sinal, o total).
   */
  orcamento_vencendo: {
    nomeCliente: string;
    clinica: string;
    total: number;
    /** AAAA-MM-DD. */
    validade: string;
    pagarOnline?: number;
    linkOrcamento: string;
  };
  /**
   * Parabéns de aniversário mandados pela clínica (12.3). Com `codigo`, leva
   * o cupom de presente só da cliente (`desconto` já escrito, ex.: "10% de
   * desconto") e o botão abre a clínica com o cupom.
   */
  parabens_aniversario: {
    nomeCliente: string;
    clinica: string;
    codigo?: string;
    desconto?: string;
    /** AAAA-MM-DD. */
    validade?: string;
    linkAgendar: string;
    linkParar: string;
  };
  /**
   * Orientações pós-procedimento (14.4): o aviso de que chegaram, com o botão
   * que abre o texto completo no app. Não leva descadastro: faz parte do
   * atendimento.
   */
  orientacoes_pos: {
    nomeCliente: string;
    clinica: string;
    titulo: string;
    servico?: string;
    profissional?: string;
    /** AAAA-MM-DD, dia do atendimento. */
    data?: string;
    linkVer: string;
  };
  /**
   * Lembrete de avaliar (12.5): sai uma vez, 2 dias depois da conclusão,
   * quando a cliente ainda não deu nota. O botão abre a tela de avaliação.
   */
  avaliacao_lembrete: {
    nomeCliente: string;
    clinica: string;
    servico?: string;
    profissional?: string;
    /** AAAA-MM-DD, dia do atendimento. */
    data?: string;
    linkAvaliar: string;
  };
}

export const CAMPOS_CLIENTES: { [M in ModeloCliente]: { [K in keyof DadosClientes[M]]-?: Campo } } = {
  boas_vindas_conta: {
    nome: { tipo: 'texto' },
    linkClinicas: { tipo: 'link' },
  },
  boas_vindas_cliente: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    endereco: { tipo: 'texto', opcional: true },
    linkAgendar: { tipo: 'link' },
    linkCriarSenha: { tipo: 'link', opcional: true },
  },
  agendamento_confirmado: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    servico: { tipo: 'texto' },
    profissional: { tipo: 'texto', opcional: true },
    inicio: { tipo: 'dataHora' },
    endereco: { tipo: 'texto', opcional: true },
    linkAgendamentos: { tipo: 'link' },
  },
  agendamento_reagendado: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    servico: { tipo: 'texto' },
    profissional: { tipo: 'texto', opcional: true },
    anterior: { tipo: 'dataHora' },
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
  retorno_procedimento: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    servico: { tipo: 'texto' },
    feitoEm: { tipo: 'dataHora' },
    retornoDias: { tipo: 'inteiro' },
    linkAgendar: { tipo: 'link' },
    linkParar: { tipo: 'link' },
  },
  sentimos_sua_falta: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    ultimaVisita: { tipo: 'dataHora' },
    linkAgendar: { tipo: 'link' },
    linkParar: { tipo: 'link' },
  },
  orcamento_enviado: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    profissional: { tipo: 'texto', opcional: true },
    total: { tipo: 'valor' },
    validade: { tipo: 'data' },
    sinalPercentual: { tipo: 'inteiro', opcional: true },
    linkOrcamento: { tipo: 'link' },
  },
  orcamento_vencendo: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    total: { tipo: 'valor' },
    validade: { tipo: 'data' },
    pagarOnline: { tipo: 'valor', opcional: true },
    linkOrcamento: { tipo: 'link' },
  },
  parabens_aniversario: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    codigo: { tipo: 'texto', opcional: true },
    desconto: { tipo: 'texto', opcional: true },
    validade: { tipo: 'data', opcional: true },
    linkAgendar: { tipo: 'link' },
    linkParar: { tipo: 'link' },
  },
  orientacoes_pos: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    titulo: { tipo: 'texto' },
    servico: { tipo: 'texto', opcional: true },
    profissional: { tipo: 'texto', opcional: true },
    data: { tipo: 'data', opcional: true },
    linkVer: { tipo: 'link' },
  },
  avaliacao_lembrete: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    servico: { tipo: 'texto', opcional: true },
    profissional: { tipo: 'texto', opcional: true },
    data: { tipo: 'data', opcional: true },
    linkAvaliar: { tipo: 'link' },
  },
};

const rodape = (clinica: string) => `Você recebeu este e-mail porque tem um cadastro em ${clinica}.`;

export const CONTEUDO_CLIENTES: { [M in ModeloCliente]: (d: DadosClientes[M]) => Conteudo } = {
  boas_vindas_conta: (d) => ({
    assunto: 'Boas-vindas ao Lembrê',
    resumo: 'Encontre uma clínica e faça o seu primeiro agendamento.',
    titulo: 'Boas-vindas ao Lembrê!',
    paragrafos: [
      `Olá, ${d.nome}! A sua conta no Lembrê está pronta.`,
      'Aqui você encontra clínicas de estética, vê os serviços e os horários livres e agenda na hora, sem precisar ligar.',
    ],
    detalhes: [
      ['1º passo', 'Escolha uma clínica'],
      ['2º passo', 'Escolha o serviço e o horário'],
      ['3º passo', 'Receba a confirmação por e-mail'],
    ],
    botao: { texto: 'Conhecer clínicas', link: d.linkClinicas },
    observacoes: [
      'Depois de agendar, você acompanha, remarca ou cancela os seus horários em "Minha agenda".',
      'Se não foi você quem criou esta conta, ignore este e-mail.',
    ],
    rodape: 'Você recebeu este e-mail porque criou uma conta no Lembrê.',
  }),

  boas_vindas_cliente: (d) => ({
    assunto: `Boas-vindas: ${d.clinica}`,
    resumo: d.linkCriarSenha ? 'Crie a sua senha para agendar pelo Lembrê.' : 'Agora você agenda os seus horários pelo Lembrê.',
    titulo: 'Boas-vindas!',
    paragrafos: [
      d.linkCriarSenha
        ? `Olá, ${d.nomeCliente}! A clínica criou o seu cadastro no Lembrê. Com ele você agenda, remarca e acompanha os seus horários.`
        : `Olá, ${d.nomeCliente}! Agora você agenda, remarca e acompanha os seus horários pelo Lembrê.`,
    ],
    detalhes: [['Clínica', d.clinica], ...linhaSe('Endereço', d.endereco)],
    botao: d.linkCriarSenha
      ? { texto: 'Criar minha senha', link: d.linkCriarSenha }
      : { texto: 'Agendar horário', link: d.linkAgendar },
    observacoes: d.linkCriarSenha
      ? ['Se o botão não abrir a tela de criar a senha, use "Esqueci minha senha" na tela de entrar, com este e-mail.']
      : ['Se não foi você quem se cadastrou, ignore este e-mail.'],
    rodape: rodape(d.clinica),
  }),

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

  // Sai quando o horário muda (pela clínica ou pela cliente), no lugar de outra confirmação.
  agendamento_reagendado: (d) => ({
    assunto: `Reagendamento realizado: ${d.servico} em ${diaMesBR(d.inicio)}`,
    resumo: `${d.clinica}, de ${dataHoraBR(d.anterior)} para ${dataHoraBR(d.inicio)}.`,
    titulo: 'Reagendamento realizado com sucesso',
    paragrafos: [`Olá, ${d.nomeCliente}! O seu agendamento foi reagendado.`],
    detalhes: [
      ['Serviço', d.servico],
      ['Data anterior', dataHoraBR(d.anterior)],
      ['Nova data', dataHoraBR(d.inicio)],
      ['Clínica', d.clinica],
      ...linhaSe('Profissional', d.profissional),
      ...linhaSe('Endereço', d.endereco),
    ],
    botao: { texto: 'Ver meus agendamentos', link: d.linkAgendamentos },
    observacoes: ['Se você não pediu esta mudança ou precisar de outro horário, fale com a clínica.'],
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

  retorno_procedimento: (d) => ({
    assunto: `Hora do retorno: ${d.servico}`,
    resumo: `${d.clinica}: agende o seu retorno.`,
    titulo: 'Está na hora do seu retorno',
    paragrafos: [
      `Olá, ${d.nomeCliente}! Você fez ${d.servico} em ${dataBR(d.feitoEm)}, e o retorno recomendado pela clínica é em ${d.retornoDias} dias.`,
    ],
    detalhes: [
      ['Serviço', d.servico],
      ['Clínica', d.clinica],
    ],
    botao: { texto: 'Agendar o retorno', link: d.linkAgendar },
    observacoes: ['Se você já marcou com a clínica, pode ignorar este e-mail.'],
    rodape: rodape(d.clinica),
    descadastro: { texto: 'Parar de receber os avisos de retorno', link: d.linkParar },
  }),

  sentimos_sua_falta: (d) => ({
    assunto: `Sentimos sua falta: ${d.clinica}`,
    resumo: 'Que tal marcar um horário?',
    titulo: 'Sentimos sua falta',
    paragrafos: [
      `Olá, ${d.nomeCliente}! Faz um tempo que você não vem: a sua última visita foi em ${dataBR(d.ultimaVisita)}. Que tal marcar um horário?`,
    ],
    detalhes: [['Clínica', d.clinica]],
    botao: { texto: 'Agendar horário', link: d.linkAgendar },
    observacoes: ['Se você já marcou com a clínica, pode ignorar este e-mail.'],
    rodape: rodape(d.clinica),
    descadastro: { texto: 'Parar de receber estes avisos', link: d.linkParar },
  }),

  orcamento_enviado: (d) => ({
    assunto: `Orçamento de ${d.clinica}`,
    resumo: `${valorBR(d.total)}, válido até ${dataBR(d.validade)}.`,
    titulo: 'Você recebeu um orçamento',
    paragrafos: [
      `Olá, ${d.nomeCliente}! ${d.clinica} preparou um orçamento para você. Veja os itens e aprove ou recuse pelo botão abaixo, sem precisar entrar no app.`,
    ],
    detalhes: [
      ['Clínica', d.clinica],
      ...linhaSe('Profissional', d.profissional),
      ['Total', valorBR(d.total)],
      ['Válido até', dataBR(d.validade)],
      ...linhaSe('Sinal', d.sinalPercentual ? `${d.sinalPercentual}% do total, na aprovação` : undefined),
    ],
    botao: { texto: 'Ver o orçamento', link: d.linkOrcamento },
    observacoes: ['Ficou com alguma dúvida? Fale com a clínica antes de aprovar.'],
    rodape: rodape(d.clinica),
  }),

  orcamento_vencendo: (d) =>
    d.pagarOnline
      ? {
          assunto: `Falta o pagamento do orçamento de ${d.clinica}`,
          resumo: `Pague online até ${dataBR(d.validade)} para confirmar.`,
          titulo: 'Falta o pagamento do orçamento',
          paragrafos: [
            `Olá, ${d.nomeCliente}! Você aprovou o orçamento de ${d.clinica}. Para confirmar, pague online até ${dataBR(d.validade)}.`,
          ],
          detalhes: [
            ['Clínica', d.clinica],
            ['Total', valorBR(d.total)],
            ['Pagar online', `a partir de ${valorBR(d.pagarOnline)}`],
            ['Válido até', dataBR(d.validade)],
          ],
          botao: { texto: 'Pagar o orçamento', link: d.linkOrcamento },
          observacoes: ['Depois dessa data o orçamento vence, e você precisa pedir outro à clínica.'],
          rodape: rodape(d.clinica),
        }
      : {
          assunto: `Seu orçamento de ${d.clinica} vale até ${dataBR(d.validade)}`,
          resumo: `${valorBR(d.total)}. Aprove ou recuse antes de vencer.`,
          titulo: 'Seu orçamento está perto de vencer',
          paragrafos: [
            `Olá, ${d.nomeCliente}! O orçamento que ${d.clinica} preparou para você vale até ${dataBR(d.validade)}. Aprove ou recuse pelo botão abaixo, sem precisar entrar no app.`,
          ],
          detalhes: [
            ['Clínica', d.clinica],
            ['Total', valorBR(d.total)],
            ['Válido até', dataBR(d.validade)],
          ],
          botao: { texto: 'Ver o orçamento', link: d.linkOrcamento },
          observacoes: ['Ficou com alguma dúvida? Fale com a clínica antes de aprovar.'],
          rodape: rodape(d.clinica),
        },

  parabens_aniversario: (d) => {
    const presente = d.codigo && d.desconto && d.validade;
    return {
      assunto: `Feliz aniversário, ${d.nomeCliente}!`,
      resumo: presente ? `${d.clinica} preparou um presente para você.` : `Um abraço de ${d.clinica}.`,
      titulo: 'Feliz aniversário!',
      paragrafos: [
        `Olá, ${d.nomeCliente}! Toda a equipe de ${d.clinica} deseja um dia lindo para você.`,
        ...(presente ? [`Para comemorar, preparamos um presente: ${d.desconto} em qualquer serviço.`] : []),
      ],
      detalhes: presente
        ? [
            ['Presente', d.desconto as string],
            ['Código', d.codigo as string],
            ['Válido até', dataBR(d.validade as string)],
          ]
        : [['Clínica', d.clinica]],
      botao: { texto: presente ? 'Agendar com o presente' : 'Agendar horário', link: d.linkAgendar },
      observacoes: presente
        ? ['O código já vai no botão. Se preferir, informe o código ao agendar ou no balcão da clínica. Ele é só seu e vale uma vez.']
        : [],
      rodape: rodape(d.clinica),
      descadastro: { texto: 'Parar de receber estes avisos', link: d.linkParar },
    };
  },

  orientacoes_pos: (d) => ({
    assunto: `Cuidados depois do seu atendimento: ${d.clinica}`,
    resumo: d.titulo,
    titulo: 'Cuidados depois do atendimento',
    paragrafos: [
      `Olá, ${d.nomeCliente}! ${d.clinica} enviou as orientações para depois do seu atendimento${d.servico ? ` de ${d.servico}` : ''}, com os produtos para usar em casa.`,
    ],
    detalhes: [
      ['Orientações', d.titulo],
      ...linhaSe('Serviço', d.servico),
      ...linhaSe('Profissional', d.profissional),
      ...linhaSe('Data', d.data ? dataBR(d.data) : undefined),
    ],
    botao: { texto: 'Ver as orientações', link: d.linkVer },
    observacoes: ['Elas ficam guardadas no app, em Perfil > Minhas orientações. Ficou com alguma dúvida? Fale com a clínica.'],
    rodape: rodape(d.clinica),
  }),

  avaliacao_lembrete: (d) => ({
    assunto: `Como foi seu atendimento em ${d.clinica}?`,
    resumo: 'Sua nota leva menos de um minuto.',
    titulo: 'Como foi seu atendimento?',
    paragrafos: [
      `Olá, ${d.nomeCliente}! Seu atendimento${d.servico ? ` de ${d.servico}` : ''} em ${d.clinica} ainda está sem nota.`,
      'Conte como foi: leva menos de um minuto e ajuda a clínica a cuidar ainda melhor de você.',
    ],
    detalhes: [
      ...linhaSe('Serviço', d.servico),
      ...linhaSe('Profissional', d.profissional),
      ...linhaSe('Data', d.data ? dataBR(d.data) : undefined),
    ],
    botao: { texto: 'Dar minha nota', link: d.linkAvaliar },
    observacoes: ['Este é o único lembrete sobre este atendimento.'],
    rodape: rodape(d.clinica),
  }),
};
