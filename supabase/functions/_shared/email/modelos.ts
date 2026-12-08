// ============================================================================
// Modelos de e-mail transacional (fase 5, item 5.1)
// ----------------------------------------------------------------------------
// Cada modelo valida os dados que recebe e monta o assunto, o HTML e a versão
// em texto. Sem Deno nem import remoto, para os testes (vitest) importarem
// direto (src/edge/sendEmail.test.ts).
//
// - Todo texto que vem de fora passa por escape antes de entrar no HTML.
// - Link só https.
// - Datas sem hora (AAAA-MM-DD) saem como estão; data com hora sai no fuso de
//   São Paulo.
// ============================================================================

export const MODELOS = [
  'boas_vindas',
  'agendamento_confirmado',
  'recibo',
  'fatura_assinatura',
  'inadimplencia',
  'trial_acabando',
] as const;
export type Modelo = (typeof MODELOS)[number];

export function ehModelo(valor: unknown): valor is Modelo {
  return typeof valor === 'string' && (MODELOS as readonly string[]).includes(valor);
}

/** Dados de cada modelo. Datas em ISO; valores em reais (número). */
export interface DadosModelo {
  /** Para o admin que acabou de cadastrar a clínica. */
  boas_vindas: { nome: string; clinica: string; trialAte: string; linkAcesso: string };
  /** Para a cliente da clínica. */
  agendamento_confirmado: {
    nomeCliente: string;
    clinica: string;
    servico: string;
    profissional?: string;
    inicio: string;
    endereco?: string;
    linkAgendamentos: string;
  };
  /** Para a cliente da clínica. Não é nota fiscal. */
  recibo: {
    nomeCliente: string;
    clinica: string;
    descricao: string;
    valor: number;
    pagoEm: string;
    formaPagamento?: string;
    linkRecibo?: string;
  };
  /** Para o admin da clínica: mensalidade do Lembrê. */
  fatura_assinatura: { nome: string; clinica: string; plano?: string; valor: number; vencimento: string; linkFatura: string };
  /** Para o admin da clínica: mensalidade vencida. */
  inadimplencia: { nome: string; clinica: string; valor: number; vencimento: string; bloqueioEm: string; linkFatura: string };
  /** Para o admin da clínica: o teste está acabando. */
  trial_acabando: { nome: string; clinica: string; trialAte: string; diasRestantes: number; linkAssinatura: string };
}

/** Quem recebe: a equipe da clínica (conta no Lembrê) ou a cliente da clínica. */
export const PUBLICO: Record<Modelo, 'clinica' | 'cliente'> = {
  boas_vindas: 'clinica',
  agendamento_confirmado: 'cliente',
  recibo: 'cliente',
  fatura_assinatura: 'clinica',
  inadimplencia: 'clinica',
  trial_acabando: 'clinica',
};

export interface EmailPronto {
  assunto: string;
  html: string;
  texto: string;
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

type Tipo = 'texto' | 'link' | 'data' | 'dataHora' | 'valor' | 'inteiro';
type Campo = { tipo: Tipo; opcional?: boolean };

const CAMPOS: { [M in Modelo]: { [K in keyof DadosModelo[M]]-?: Campo } } = {
  boas_vindas: {
    nome: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    trialAte: { tipo: 'data' },
    linkAcesso: { tipo: 'link' },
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
  recibo: {
    nomeCliente: { tipo: 'texto' },
    clinica: { tipo: 'texto' },
    descricao: { tipo: 'texto' },
    valor: { tipo: 'valor' },
    pagoEm: { tipo: 'dataHora' },
    formaPagamento: { tipo: 'texto', opcional: true },
    linkRecibo: { tipo: 'link', opcional: true },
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
};

const DATA_RE = /^\d{4}-\d{2}-\d{2}/;
const DATA_HORA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const TEXTO_MAX = 200;

function campoValido(tipo: Tipo, v: unknown): boolean {
  switch (tipo) {
    case 'texto':
      // Sem quebra de linha: o texto pode ir para o assunto e para o remetente.
      return typeof v === 'string' && v.trim().length > 0 && v.length <= TEXTO_MAX && !/[\r\n]/.test(v);
    case 'link': {
      if (typeof v !== 'string') return false;
      try {
        return new URL(v).protocol === 'https:';
      } catch {
        return false;
      }
    }
    case 'data':
      return typeof v === 'string' && DATA_RE.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10)));
    case 'dataHora':
      return typeof v === 'string' && DATA_HORA_RE.test(v) && !Number.isNaN(Date.parse(v));
    case 'valor':
      return typeof v === 'number' && Number.isFinite(v) && v >= 0;
    case 'inteiro':
      return typeof v === 'number' && Number.isInteger(v) && v >= 0;
  }
}

export type Validacao<M extends Modelo> = { ok: true; dados: DadosModelo[M] } | { ok: false; campo: string };

/** Confere os dados do modelo. Devolve o primeiro campo inválido ou ausente. */
export function validarDados<M extends Modelo>(modelo: M, dados: unknown): Validacao<M> {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return { ok: false, campo: 'dados' };
  const d = dados as Record<string, unknown>;
  for (const [nome, campo] of Object.entries(CAMPOS[modelo]) as [string, Campo][]) {
    const v = d[nome];
    if (v === undefined || v === null || v === '') {
      if (campo.opcional) continue;
      return { ok: false, campo: nome };
    }
    if (!campoValido(campo.tipo, v)) return { ok: false, campo: nome };
  }
  return { ok: true, dados: d as unknown as DadosModelo[M] };
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

const FUSO = 'America/Sao_Paulo';

export function escaparHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** AAAA-MM-DD do instante, no fuso de São Paulo. */
export function diaSP(instante: Date | string): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(instante),
  );
}

/**
 * → DD/MM/AAAA. Só a data (AAAA-MM-DD) sai como está; com hora (timestamptz
 * do banco), vale o dia em São Paulo.
 */
export function dataBR(iso: string): string {
  const dia = DATA_HORA_RE.test(iso) ? diaSP(iso) : iso.slice(0, 10);
  const [a, m, d] = dia.split('-');
  return `${d}/${m}/${a}`;
}

/** Data e hora no fuso de São Paulo: "terça-feira, 15/12/2026 às 14:30". */
export function dataHoraBR(iso: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const p = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === tipo)?.value ?? '';
  return `${p('weekday')}, ${p('day')}/${p('month')}/${p('year')} às ${p('hour')}:${p('minute')}`;
}

/** Só a data (DD/MM) no fuso de São Paulo, para o assunto. */
function diaMesBR(iso: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' }).formatToParts(
    new Date(iso),
  );
  const p = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === tipo)?.value ?? '';
  return `${p('day')}/${p('month')}`;
}

/** R$ com espaço normal: o Intl separa com NBSP, que atrapalha no texto puro de alguns leitores. */
export function valorBR(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

/** O conteúdo de um e-mail, em texto puro; o layout cuida do HTML. */
interface Conteudo {
  assunto: string;
  /** Linha que o leitor de e-mail mostra ao lado do assunto. */
  resumo: string;
  titulo: string;
  paragrafos: string[];
  detalhes?: [rotulo: string, valor: string][];
  botao?: { texto: string; link: string };
  /** Parágrafos depois do botão. */
  observacoes?: string[];
  rodape: string;
}

const COR = '#2F5E46';
const MARCA = 'Lembrê';
const SITE = 'lembre.app.br';
/** Logo escrito (fundo preto: o cabeçalho do e-mail é preto para casar). */
export const LOGO_URL = 'https://lembre.app.br/lembre-escrito.jpeg';

function montarHtml(c: Conteudo): string {
  const e = escaparHtml;
  const paragrafo = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#1f2937">${e(t)}</p>`;
  const detalhes = c.detalhes?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-collapse:collapse">${c.detalhes
        .map(
          ([r, v]) =>
            `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;width:40%">${e(r)}</td>` +
            `<td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;font-weight:600">${e(v)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const botao = c.botao
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:${COR}">` +
      `<a href="${e(c.botao.link)}" style="display:inline-block;padding:12px 24px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${e(c.botao.texto)}</a>` +
      `</td></tr></table>`
    : '';
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(c.assunto)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(c.resumo)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px">
<tr><td align="center" style="padding:20px 32px;background:#000000;border-radius:12px 12px 0 0">
<img src="${LOGO_URL}" width="200" height="67" alt="${MARCA}" style="display:block;border:0;width:200px;height:auto;font-size:22px;font-weight:700;color:#1f7a4d">
</td></tr>
<tr><td style="padding:32px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#111827">${e(c.titulo)}</h1>
${c.paragrafos.map(paragrafo).join('\n')}
${detalhes}${botao}
${(c.observacoes ?? []).map(paragrafo).join('\n')}
</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #e5e7eb;font-size:12px;line-height:18px;color:#6b7280">${e(c.rodape)}<br>${MARCA} · ${SITE}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

function montarTexto(c: Conteudo): string {
  const blocos: string[] = [c.titulo, ...c.paragrafos];
  if (c.detalhes?.length) blocos.push(c.detalhes.map(([r, v]) => `${r}: ${v}`).join('\n'));
  if (c.botao) blocos.push(`${c.botao.texto}: ${c.botao.link}`);
  blocos.push(...(c.observacoes ?? []));
  blocos.push(`--\n${c.rodape}\n${MARCA} · ${SITE}`);
  return blocos.join('\n\n');
}

const RODAPE_CONTA = 'Você recebeu este e-mail porque tem uma conta no Lembrê.';
const rodapeCliente = (clinica: string) => `Você recebeu este e-mail porque tem um cadastro em ${clinica}.`;

const CONTEUDO: { [M in Modelo]: (d: DadosModelo[M]) => Conteudo } = {
  boas_vindas: (d) => ({
    assunto: `Boas-vindas ao Lembrê, ${d.nome}`,
    resumo: `O teste gratuito de ${d.clinica} vai até ${dataBR(d.trialAte)}.`,
    titulo: 'Sua agenda está pronta',
    paragrafos: [
      `Olá, ${d.nome}! A conta de ${d.clinica} no Lembrê foi criada.`,
      `O período de teste gratuito vai até ${dataBR(d.trialAte)}. Para começar, cadastre os serviços, os horários e a equipe.`,
    ],
    botao: { texto: 'Acessar o Lembrê', link: d.linkAcesso },
    observacoes: ['Se não foi você quem criou esta conta, ignore este e-mail.'],
    rodape: RODAPE_CONTA,
  }),

  agendamento_confirmado: (d) => ({
    assunto: `Agendamento confirmado: ${d.servico} em ${diaMesBR(d.inicio)}`,
    resumo: `${d.clinica}, ${dataHoraBR(d.inicio)}.`,
    titulo: 'Seu horário está confirmado',
    // Sai quando a clínica confirma e quando a própria cliente confirma pelo lembrete.
    paragrafos: [`Olá, ${d.nomeCliente}! O seu agendamento em ${d.clinica} está confirmado.`],
    detalhes: [
      ['Serviço', d.servico],
      ['Quando', dataHoraBR(d.inicio)],
      ...(d.profissional ? [['Profissional', d.profissional] as [string, string]] : []),
      ...(d.endereco ? [['Endereço', d.endereco] as [string, string]] : []),
    ],
    botao: { texto: 'Ver meus agendamentos', link: d.linkAgendamentos },
    observacoes: ['Se precisar remarcar ou cancelar, use o botão acima ou fale com a clínica.'],
    rodape: rodapeCliente(d.clinica),
  }),

  recibo: (d) => ({
    assunto: `Recibo de pagamento: ${d.clinica}`,
    resumo: `${valorBR(d.valor)} em ${dataHoraBR(d.pagoEm)}.`,
    titulo: 'Pagamento recebido',
    paragrafos: [`Olá, ${d.nomeCliente}! ${d.clinica} registrou o seu pagamento. Guarde este e-mail como recibo.`],
    detalhes: [
      ['Descrição', d.descricao],
      ['Valor', valorBR(d.valor)],
      ['Data', dataHoraBR(d.pagoEm)],
      ...(d.formaPagamento ? [['Forma de pagamento', d.formaPagamento] as [string, string]] : []),
    ],
    ...(d.linkRecibo ? { botao: { texto: 'Ver recibo', link: d.linkRecibo } } : {}),
    observacoes: ['Este recibo não substitui a nota fiscal.'],
    rodape: rodapeCliente(d.clinica),
  }),

  fatura_assinatura: (d) => ({
    assunto: `Fatura do Lembrê: ${valorBR(d.valor)}, vence em ${dataBR(d.vencimento)}`,
    resumo: `Assinatura de ${d.clinica}.`,
    titulo: 'Sua fatura está disponível',
    paragrafos: [`Olá, ${d.nome}! A fatura da assinatura de ${d.clinica} no Lembrê já está disponível.`],
    detalhes: [
      ...(d.plano ? [['Plano', d.plano] as [string, string]] : []),
      ['Valor', valorBR(d.valor)],
      ['Vencimento', dataBR(d.vencimento)],
    ],
    botao: { texto: 'Ver fatura', link: d.linkFatura },
    rodape: RODAPE_CONTA,
  }),

  inadimplencia: (d) => ({
    assunto: 'Pagamento pendente no Lembrê',
    resumo: `Pague até ${dataBR(d.bloqueioEm)} para manter o acesso.`,
    titulo: 'Não recebemos o pagamento da sua assinatura',
    paragrafos: [
      `Olá, ${d.nome}. A fatura de ${valorBR(d.valor)} da assinatura de ${d.clinica}, com vencimento em ${dataBR(d.vencimento)}, ainda está em aberto.`,
      `Para manter o acesso, faça o pagamento até ${dataBR(d.bloqueioEm)}.`,
    ],
    botao: { texto: 'Pagar fatura', link: d.linkFatura },
    observacoes: ['Se você já pagou, desconsidere este aviso. No boleto, a confirmação pode levar até 3 dias úteis.'],
    rodape: RODAPE_CONTA,
  }),

  trial_acabando: (d) => {
    const quando =
      d.diasRestantes === 0 ? 'termina hoje' : d.diasRestantes === 1 ? 'termina amanhã' : `termina em ${d.diasRestantes} dias`;
    return {
      assunto: `Seu teste do Lembrê ${quando}`,
      resumo: `Escolha um plano para continuar depois de ${dataBR(d.trialAte)}.`,
      titulo: `Seu teste ${quando}`,
      paragrafos: [
        `Olá, ${d.nome}! O período de teste de ${d.clinica} vai até ${dataBR(d.trialAte)}.`,
        'Para continuar usando o Lembrê sem interrupção, escolha um plano e cadastre a forma de pagamento. O que você cadastrou durante o teste continua no lugar.',
      ],
      botao: { texto: 'Escolher plano', link: d.linkAssinatura },
      rodape: RODAPE_CONTA,
    };
  },
};

/** Monta o e-mail. Os dados precisam ter passado por validarDados. */
export function montarEmail<M extends Modelo>(modelo: M, dados: DadosModelo[M]): EmailPronto {
  const c = (CONTEUDO[modelo] as (d: DadosModelo[M]) => Conteudo)(dados);
  return { assunto: c.assunto, html: montarHtml(c), texto: montarTexto(c) };
}
