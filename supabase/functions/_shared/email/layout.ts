// ============================================================================
// Layout e formatação comuns a todos os e-mails (clientes, clínicas e login).
// Sem Deno nem import remoto (testado em src/edge/sendEmail.test.ts).
// ============================================================================

const FUSO = 'America/Sao_Paulo';
export const DATA_RE = /^\d{4}-\d{2}-\d{2}/;
export const DATA_HORA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const COR = '#2F5E46';
export const MARCA = 'Lembrê';
const SITE = 'lembre.app.br';
/** Logo escrito (fundo preto: o cabeçalho do e-mail é preto para casar). */
export const LOGO_URL = 'https://lembre.app.br/lembre-escrito.jpeg';

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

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

function partesSP(iso: string, opcoes: Intl.DateTimeFormatOptions) {
  const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...opcoes }).formatToParts(new Date(iso));
  return (tipo: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === tipo)?.value ?? '';
}

/** Data e hora no fuso de São Paulo: "terça-feira, 15/12/2026 às 14:30". */
export function dataHoraBR(iso: string): string {
  const p = partesSP(iso, {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${p('weekday')}, ${p('day')}/${p('month')}/${p('year')} às ${p('hour')}:${p('minute')}`;
}

/** Só o dia e o mês (DD/MM) no fuso de São Paulo, para o assunto. */
export function diaMesBR(iso: string): string {
  const p = partesSP(iso, { day: '2-digit', month: '2-digit' });
  return `${p('day')}/${p('month')}`;
}

/** R$ com espaço normal: o Intl separa com NBSP, que atrapalha no texto puro de alguns leitores. */
export function valorBR(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

export type Linha = [rotulo: string, valor: string];

/** O conteúdo de um e-mail, em texto puro; o layout cuida do HTML. */
export interface Conteudo {
  assunto: string;
  /** Linha que o leitor de e-mail mostra ao lado do assunto. */
  resumo: string;
  titulo: string;
  paragrafos: string[];
  detalhes?: Linha[];
  botao?: { texto: string; link: string };
  /** Parágrafos depois do botão. */
  observacoes?: string[];
  rodape: string;
  /** Link de parar de receber este tipo de e-mail, no rodapé. */
  descadastro?: { texto: string; link: string };
}

export interface EmailPronto {
  assunto: string;
  html: string;
  texto: string;
}

/** Linha opcional da tabela: some quando o valor não existe. */
export function linhaSe(rotulo: string, valor: string | undefined | null): Linha[] {
  return valor ? [[rotulo, valor]] : [];
}

export function montarHtml(c: Conteudo): string {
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
  const descadastro = c.descadastro
    ? ` <a href="${e(c.descadastro.link)}" style="color:#6b7280;text-decoration:underline">${e(c.descadastro.texto)}</a>`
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
<tr><td style="padding:20px 32px;border-top:1px solid #e5e7eb;font-size:12px;line-height:18px;color:#6b7280">${e(c.rodape)}${descadastro}<br>${MARCA} · ${SITE}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

export function montarTexto(c: Conteudo): string {
  const blocos: string[] = [c.titulo, ...c.paragrafos];
  if (c.detalhes?.length) blocos.push(c.detalhes.map(([r, v]) => `${r}: ${v}`).join('\n'));
  if (c.botao) blocos.push(`${c.botao.texto}: ${c.botao.link}`);
  blocos.push(...(c.observacoes ?? []));
  const descadastro = c.descadastro ? `\n${c.descadastro.texto}: ${c.descadastro.link}` : '';
  blocos.push(`--\n${c.rodape}${descadastro}\n${MARCA} · ${SITE}`);
  return blocos.join('\n\n');
}

export function montar(c: Conteudo): EmailPronto {
  return { assunto: c.assunto, html: montarHtml(c), texto: montarTexto(c) };
}
