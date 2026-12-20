// Aniversariantes (12.3): tipos e regras da tela, sem acesso ao banco. A lista,
// o cupom de presente e o texto pronto vêm do banco (migration
// 20270109000000_aniversariantes.sql: aniversariantes, enviar_parabens).
export { NASCIMENTO_MIN, hojeLocal, nascimentoDeTexto, nascimentoValido } from './nascimento';

export type PeriodoAniversario = 'hoje' | 'semana' | 'mes' | 'proximo';
export const PERIODOS: readonly PeriodoAniversario[] = ['hoje', 'semana', 'mes', 'proximo'];

export type TipoPresente = 'percentual' | 'reais';
export type CanalParabens = 'whatsapp' | 'app';

export interface Aniversariante {
  clienteId: string;
  nome: string;
  telefone: string | null;
  avatarUrl: string | null;
  /** AAAA-MM-DD. */
  dataNascimento: string;
  /** AAAA-MM-DD: o aniversário dentro do período. */
  aniversario: string;
  idade: number;
  ultimaVisita: string | null;
  recebeApp: boolean;
  temEmail: boolean;
  whatsappEm: string | null;
  appEm: string | null;
  cupomCodigo: string | null;
}

export interface ConfigAniversario {
  presenteAtivo: boolean;
  presenteTipo: TipoPresente;
  presenteValor: number;
  presenteDias: number;
  textoPresente: string;
  textoSemPresente: string;
}

/** O que enviar_parabens devolve. `texto` vem com {{link}} para a tela trocar. */
export interface ResultadoParabens {
  envioId: string;
  canal: CanalParabens;
  aniversario: string;
  idade: number;
  codigo: string | null;
  tipo: TipoPresente | null;
  valor: number | null;
  validade: string | null;
  email: boolean;
  link: string;
  texto: string;
}

/** Os mesmos padrões do banco (aniversarios_config). */
export const TEXTO_PRESENTE_PADRAO =
  'Feliz aniversário, {{cliente}}! A {{clinica}} preparou um presente para você: {{presente}} em qualquer serviço até {{validade}}. Use o código {{cupom}} ou agende por aqui: {{link}}';
export const TEXTO_SEM_PRESENTE_PADRAO =
  'Feliz aniversário, {{cliente}}! Toda a equipe da {{clinica}} deseja um dia lindo para você. {{link}}';

export const CONFIG_ANIVERSARIO_PADRAO: ConfigAniversario = {
  presenteAtivo: true,
  presenteTipo: 'percentual',
  presenteValor: 10,
  presenteDias: 30,
  textoPresente: TEXTO_PRESENTE_PADRAO,
  textoSemPresente: TEXTO_SEM_PRESENTE_PADRAO,
};

export const VARIAVEIS_PARABENS = ['cliente', 'clinica', 'presente', 'validade', 'cupom', 'link'] as const;
export const DIAS_PRESENTE = [7, 15, 30, 60, 90] as const;
export const TEXTO_MAX = 500;

const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** AAAA-MM-DD + n dias. */
export const somarDias = (dia: string, n: number) => iso(utc(dia) + n * 86_400_000);

/** Último dia do mês de AAAA-MM-DD. */
const fimDoMes = (dia: string) => {
  const [a, m] = dia.split('-').map(Number);
  return iso(Date.UTC(a, m, 0));
};

/**
 * Intervalo de cada período, a partir de hoje (AAAA-MM-DD). "Este mês" pega o
 * mês inteiro, para a clínica ainda mandar os parabéns atrasados.
 */
export function intervaloDoPeriodo(p: PeriodoAniversario, hoje: string): { de: string; ate: string } {
  switch (p) {
    case 'hoje':
      return { de: hoje, ate: hoje };
    case 'semana':
      return { de: hoje, ate: somarDias(hoje, 6) };
    case 'mes':
      return { de: `${hoje.slice(0, 7)}-01`, ate: fimDoMes(hoje) };
    case 'proximo': {
      const inicio = somarDias(fimDoMes(hoje), 1);
      return { de: inicio, ate: fimDoMes(inicio) };
    }
  }
}

const bissexto = (a: number) => a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);

/** O aniversário de quem nasceu em `nasc` no ano `ano` (29/02 vira 28/02), como o banco. */
export function aniversarioEm(nasc: string, ano: number): string {
  const [, m, d] = nasc.slice(0, 10).split('-').map(Number);
  const dia = m === 2 && d === 29 && !bissexto(ano) ? 28 : d;
  return `${ano}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Faz aniversário hoje? */
export const fazAniversarioHoje = (nasc: string | null | undefined, hoje: string) =>
  !!nasc && aniversarioEm(nasc, Number(hoje.slice(0, 4))) === hoje;

/** Idade em `hoje`. */
export function idadeEm(nasc: string, hoje: string): number {
  const ano = Number(hoje.slice(0, 4));
  const anos = ano - Number(nasc.slice(0, 4));
  return aniversarioEm(nasc, ano) <= hoje ? anos : anos - 1;
}

/** "10% de desconto" ou "R$ 20,00 de desconto", como o banco escreve. */
export function textoPresente(tipo: TipoPresente, valor: number): string {
  if (tipo === 'percentual') return `${String(Number(valor)).replace('.', ',')}% de desconto`;
  const reais = Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `R$ ${reais} de desconto`;
}

/** A configuração pode ser salva? Devolve a chave do erro (i18n) ou null. */
export function erroConfig(c: ConfigAniversario): string | null {
  if (c.presenteAtivo) {
    const v = Number(c.presenteValor);
    if (!Number.isFinite(v) || v <= 0 || v > 99999.99 || (c.presenteTipo === 'percentual' && v > 100)) {
      return 'aniversarios.erroValor';
    }
    if (!Number.isInteger(c.presenteDias) || c.presenteDias < 7 || c.presenteDias > 90) return 'aniversarios.erroDias';
  }
  const ok = (t: string) => t.trim().length > 0 && t.length <= TEXTO_MAX;
  if (!ok(c.textoPresente) || !ok(c.textoSemPresente)) return 'aniversarios.erroTexto';
  return null;
}

/** O texto do servidor com o link completo no lugar de {{link}}. */
export const textoComLink = (texto: string, origem: string, link: string) =>
  texto.replaceAll('{{link}}', `${origem}${link}`).trim();

/** Já mandou os parabéns neste ano (por algum canal)? */
export const jaEnviado = (a: Pick<Aniversariante, 'whatsappEm' | 'appEm'>) => !!(a.whatsappEm || a.appEm);

/** Lê o jsonb de enviar_parabens. */
export function lerResultado(j: unknown): ResultadoParabens {
  const r = (j ?? {}) as Record<string, unknown>;
  const txt = (k: string) => (r[k] == null ? null : String(r[k]));
  return {
    envioId: String(r.envio_id ?? ''),
    canal: r.canal === 'app' ? 'app' : 'whatsapp',
    aniversario: String(r.aniversario ?? '').slice(0, 10),
    idade: Number(r.idade ?? 0),
    codigo: txt('codigo'),
    tipo: r.tipo === 'percentual' || r.tipo === 'reais' ? r.tipo : null,
    valor: r.valor == null ? null : Number(r.valor),
    validade: txt('validade')?.slice(0, 10) ?? null,
    email: r.email === true,
    link: String(r.link ?? ''),
    texto: String(r.texto ?? ''),
  };
}
