// ============================================================================
// E-mails para as CLÍNICAS (admins): a conta no Lembrê e a mensalidade que a
// clínica paga pelo sistema; e o convite de quem entra na equipe. Remetente
// "Lembrê".
// ============================================================================
import { dataBR, linhaSe, valorBR, type Conteudo } from '../layout.ts';
import type { Campo } from './campos.ts';

export const MODELOS_CLINICAS = ['boas_vindas', 'fatura_assinatura', 'inadimplencia', 'trial_acabando', 'convite_equipe'] as const;
export type ModeloClinica = (typeof MODELOS_CLINICAS)[number];

export interface DadosClinicas {
  /** Admin que acabou de cadastrar a clínica. `linkAcesso` confirma o e-mail e entra. */
  boas_vindas: { nome: string; clinica: string; trialAte: string; linkAcesso: string };
  /** Mensalidade do Lembrê disponível para pagar. */
  fatura_assinatura: { nome: string; clinica: string; plano?: string; valor: number; vencimento: string; linkFatura: string };
  /** Mensalidade do Lembrê vencida. */
  inadimplencia: { nome: string; clinica: string; valor: number; vencimento: string; bloqueioEm: string; linkFatura: string };
  /** O teste gratuito está acabando. */
  trial_acabando: { nome: string; clinica: string; trialAte: string; diasRestantes: number; linkAssinatura: string };
  /** A clínica pôs a pessoa na equipe; o link cria a senha (a conta nasce sem confirmação). */
  convite_equipe: { nome: string; clinica: string; acesso: string; linkCriarSenha: string };
}

export const CAMPOS_CLINICAS: { [M in ModeloClinica]: { [K in keyof DadosClinicas[M]]-?: Campo } } = {
  boas_vindas: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    trialAte: { tipo: 'data' },
    linkAcesso: { tipo: 'link' },
  },
  fatura_assinatura: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    plano: { tipo: 'texto', opcional: true },
    valor: { tipo: 'valor' },
    vencimento: { tipo: 'data' },
    linkFatura: { tipo: 'link' },
  },
  inadimplencia: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    valor: { tipo: 'valor' },
    vencimento: { tipo: 'data' },
    bloqueioEm: { tipo: 'data' },
    linkFatura: { tipo: 'link' },
  },
  trial_acabando: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    trialAte: { tipo: 'data' },
    diasRestantes: { tipo: 'inteiro' },
    linkAssinatura: { tipo: 'link' },
  },
  convite_equipe: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    acesso: { tipo: 'texto' },
    linkCriarSenha: { tipo: 'link' },
  },
};

const RODAPE = 'Você recebeu este e-mail porque administra uma clínica no Lembrê.';

export const CONTEUDO_CLINICAS: { [M in ModeloClinica]: (d: DadosClinicas[M]) => Conteudo } = {
  boas_vindas: (d) => ({
    assunto: `Boas-vindas ao Lembrê, ${d.nome}`,
    resumo: `O teste gratuito vai até ${dataBR(d.trialAte)}.`,
    titulo: 'Sua agenda está pronta',
    paragrafos: [
      `Olá, ${d.nome}! A conta da sua clínica no Lembrê foi criada.`,
      'Para entrar, confirme o seu e-mail pelo botão abaixo.',
    ],
    detalhes: [
      ['Clínica', d.clinica],
      ['Teste gratuito até', dataBR(d.trialAte)],
    ],
    botao: { texto: 'Confirmar e-mail e entrar', link: d.linkAcesso },
    observacoes: [
      'Para começar, cadastre os serviços, os horários e a equipe.',
      'O link vale por tempo limitado. Se ele expirar, use "Esqueci minha senha" na tela de entrar, com este e-mail.',
      'Se não foi você quem criou esta conta, ignore este e-mail.',
    ],
    rodape: RODAPE,
  }),

  fatura_assinatura: (d) => ({
    assunto: `Mensalidade do Lembrê: ${valorBR(d.valor)}, vence em ${dataBR(d.vencimento)}`,
    resumo: `A fatura da mensalidade do sistema está disponível.`,
    titulo: 'A fatura da sua mensalidade está disponível',
    paragrafos: [`Olá, ${d.nome}! A fatura da mensalidade do Lembrê, o sistema de agenda da sua clínica, já está disponível.`],
    detalhes: [
      ['Clínica', d.clinica],
      ...linhaSe('Plano', d.plano),
      ['Valor', valorBR(d.valor)],
      ['Vencimento', dataBR(d.vencimento)],
    ],
    botao: { texto: 'Ver fatura', link: d.linkFatura },
    rodape: RODAPE,
  }),

  inadimplencia: (d) => ({
    assunto: 'Mensalidade do Lembrê em atraso',
    resumo: `Pague até ${dataBR(d.bloqueioEm)} para manter o acesso.`,
    titulo: 'Não recebemos o pagamento da mensalidade',
    paragrafos: [
      `Olá, ${d.nome}. A mensalidade do Lembrê, o sistema de agenda da sua clínica, venceu e ainda não recebemos o pagamento.`,
    ],
    detalhes: [
      ['Clínica', d.clinica],
      ['Valor', valorBR(d.valor)],
      ['Vencimento', dataBR(d.vencimento)],
      ['Pague até', dataBR(d.bloqueioEm)],
    ],
    botao: { texto: 'Pagar fatura', link: d.linkFatura },
    observacoes: [
      `Depois de ${dataBR(d.bloqueioEm)}, a clínica fica só para consulta no Lembrê até o pagamento.`,
      'Se você já pagou, desconsidere este aviso. No boleto, a confirmação pode levar até 3 dias úteis.',
    ],
    rodape: RODAPE,
  }),

  trial_acabando: (d) => {
    const quando =
      d.diasRestantes === 0 ? 'termina hoje' : d.diasRestantes === 1 ? 'termina amanhã' : `termina em ${d.diasRestantes} dias`;
    return {
      assunto: `Seu teste do Lembrê ${quando}`,
      resumo: `Escolha um plano para continuar depois de ${dataBR(d.trialAte)}.`,
      titulo: `Seu teste ${quando}`,
      paragrafos: [`Olá, ${d.nome}! O período de teste gratuito da sua clínica no Lembrê está acabando.`],
      detalhes: [
        ['Clínica', d.clinica],
        ['Teste gratuito até', dataBR(d.trialAte)],
      ],
      botao: { texto: 'Escolher plano', link: d.linkAssinatura },
      observacoes: [
        'Para continuar usando o Lembrê sem interrupção, escolha um plano e cadastre a forma de pagamento. O que você cadastrou durante o teste continua no lugar.',
      ],
      rodape: RODAPE,
    };
  },

  convite_equipe: (d) => ({
    assunto: `${d.clinica} adicionou você à equipe no Lembrê`,
    resumo: 'Crie a sua senha para entrar.',
    titulo: 'Boas-vindas à equipe',
    paragrafos: [`Olá, ${d.nome}! ${d.clinica} cadastrou você na equipe do Lembrê, o sistema de agenda da clínica.`],
    detalhes: [
      ['Clínica', d.clinica],
      ['Acesso', d.acesso],
    ],
    botao: { texto: 'Criar minha senha', link: d.linkCriarSenha },
    observacoes: [
      'O link vale por tempo limitado. Se ele expirar, use "Esqueci minha senha" na tela de entrar, com este e-mail.',
      'Se você não conhece esta clínica, ignore este e-mail.',
    ],
    rodape: 'Você recebeu este e-mail porque uma clínica adicionou você à equipe dela no Lembrê.',
  }),
};
