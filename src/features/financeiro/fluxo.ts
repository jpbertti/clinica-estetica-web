// Fluxo de caixa (item 11.1.3): a janela do período e o agrupamento dos dias
// que vêm de financeiro_fluxo (um por dia) em dia, semana ou mês.
import { limitesDoMes, somarMes } from './despesas';

export type Agrupamento = 'dia' | 'semana' | 'mes';

export interface DiaFluxo {
  /** AAAA-MM-DD */
  dia: string;
  entradas: number;
  saidas: number;
  entradasPrevistas: number;
  saidasPrevistas: number;
}

export interface PeriodoFluxo extends Omit<DiaFluxo, 'dia'> {
  /** Rótulo curto do eixo ("05", "07–13", "jan"). */
  rotulo: string;
  /** Rótulo da dica e da tabela ("qua., 10/12", "07/12 a 13/12", "janeiro"). */
  rotuloLongo: string;
  de: string;
  ate: string;
}

const dd = (n: number) => String(n).padStart(2, '0');
const parse = (d: string) => {
  const [a, m, x] = d.split('-').map(Number);
  return new Date(a, m - 1, x);
};

/** Dia e semana mostram o mês da data; mês mostra o ano. */
export function janelaFluxo(ag: Agrupamento, ref: string): { de: string; ate: string } {
  if (ag === 'mes') return { de: `${ref.slice(0, 4)}-01-01`, ate: `${ref.slice(0, 4)}-12-31` };
  const { inicio, fim } = limitesDoMes(ref.slice(0, 7));
  return { de: inicio, ate: fim };
}

/** As setas andam um mês (dia, semana) ou um ano (mês). Devolve o 1º dia da nova janela. */
export function moverJanela(ag: Agrupamento, ref: string, n: number): string {
  if (ag === 'mes') return `${Number(ref.slice(0, 4)) + n}-01-01`;
  return `${somarMes(ref.slice(0, 7), n)}-01`;
}

const vazio = () => ({ entradas: 0, saidas: 0, entradasPrevistas: 0, saidasPrevistas: 0 });
const somar = (alvo: ReturnType<typeof vazio>, d: DiaFluxo) => {
  alvo.entradas += d.entradas;
  alvo.saidas += d.saidas;
  alvo.entradasPrevistas += d.entradasPrevistas;
  alvo.saidasPrevistas += d.saidasPrevistas;
};

export function agruparFluxo(dias: DiaFluxo[], ag: Agrupamento, lang: string): PeriodoFluxo[] {
  const grupos = new Map<string, PeriodoFluxo>();
  for (const d of dias) {
    const data = parse(d.dia);
    let chave: string;
    let base: Omit<PeriodoFluxo, keyof ReturnType<typeof vazio>>;
    if (ag === 'dia') {
      chave = d.dia;
      base = {
        rotulo: dd(data.getDate()),
        rotuloLongo: data.toLocaleDateString(lang, { weekday: 'short', day: '2-digit', month: '2-digit' }),
        de: d.dia,
        ate: d.dia,
      };
    } else if (ag === 'semana') {
      // Semana de segunda a domingo, cortada no mês.
      const segunda = new Date(data);
      segunda.setDate(data.getDate() - ((data.getDay() + 6) % 7));
      const ini = segunda.getMonth() === data.getMonth() ? segunda : new Date(data.getFullYear(), data.getMonth(), 1);
      const domingo = new Date(segunda);
      domingo.setDate(segunda.getDate() + 6);
      const ultimoDoMes = new Date(data.getFullYear(), data.getMonth() + 1, 0);
      const fim = domingo.getMonth() === data.getMonth() ? domingo : ultimoDoMes;
      chave = `${ini.getFullYear()}-${dd(ini.getMonth() + 1)}-${dd(ini.getDate())}`;
      const curta = (x: Date) => x.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });
      base = {
        rotulo: `${dd(ini.getDate())}–${dd(fim.getDate())}`,
        rotuloLongo: `${curta(ini)} – ${curta(fim)}`,
        de: chave,
        ate: `${fim.getFullYear()}-${dd(fim.getMonth() + 1)}-${dd(fim.getDate())}`,
      };
    } else {
      chave = d.dia.slice(0, 7);
      const primeiro = new Date(data.getFullYear(), data.getMonth(), 1);
      base = {
        rotulo: primeiro.toLocaleDateString(lang, { month: 'short' }).replace('.', ''),
        rotuloLongo: primeiro.toLocaleDateString(lang, { month: 'long', year: 'numeric' }),
        de: `${chave}-01`,
        ate: limitesDoMes(chave).fim,
      };
    }
    let g = grupos.get(chave);
    if (!g) {
      g = { ...base, ...vazio() };
      grupos.set(chave, g);
    }
    somar(g, d);
  }
  return [...grupos.values()];
}

export function totaisFluxo(dias: DiaFluxo[]) {
  const t = vazio();
  for (const d of dias) somar(t, d);
  return {
    ...t,
    saldo: t.entradas - t.saidas,
    saldoPrevisto: t.entradasPrevistas - t.saidasPrevistas,
  };
}
