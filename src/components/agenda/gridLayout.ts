import { PROF_PALETTE as PROF_TONES } from '@/theme/tokens';
/**
 * Lógica pura (sem JSX) da timeline da agenda: constantes de horário, tipos,
 * paleta de cor por profissional e cálculo de posição dos cards. Fica num
 * arquivo separado de `AgendaViews.tsx` para não misturar utilitários com
 * componentes (mantém o Fast Refresh feliz) e poder ser reusada pelo grid de
 * 1 profissional e pelo grid multi-profissional.
 */
import { temDevolucaoPendente } from '@/features/agenda/confirmacoes';
import type { AppointmentModel } from '@/types/models';

export const GRID_START_HOUR = 8;
export const GRID_END_HOUR = 21;

export interface LunchTime {
  inicio: { h: number; m: number };
  fim: { h: number; m: number };
}

export interface AgendaBlock {
  dia_todo: boolean;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  motivo?: string | null;
}

export interface PlacedCard {
  appt: AppointmentModel;
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
}

/** Cor (tom pastel) por profissional — aplicada via style inline. */
export interface ProfTone {
  bg: string;
  border: string;
  bar: string;
  text: string;
}

export interface ProfColumn {
  id: string;
  nome: string;
  avatarUrl?: string | null;
}

export const PROF_PALETTE: readonly ProfTone[] = PROF_TONES;

export function professionalColor(idx: number): ProfTone {
  return PROF_PALETTE[((idx % PROF_PALETTE.length) + PROF_PALETTE.length) % PROF_PALETTE.length];
}

/** Cancelado não ocupa a agenda: o horário fica livre e o cartão vira uma faixa pequena por baixo. */
export function ehCancelado(a: AppointmentModel): boolean {
  return a.status === 'cancelado';
}

export function semCancelados(appointments: AppointmentModel[]): AppointmentModel[] {
  return appointments.filter((a) => !ehCancelado(a));
}

/** Altura da faixa do cancelado (px): status, serviço e cliente em duas linhas. */
export const ALTURA_CANCELADO = 52;

/**
 * Posiciona os cancelados sem mexer nos ativos: altura fixa a partir do início,
 * lado a lado só entre eles. Ficam por baixo dos ativos (desenhados antes).
 */
export function posicionarCancelados(
  appointments: AppointmentModel[],
  topDe: (inicio: Date) => number,
): PlacedCard[] {
  const itens = appointments
    .filter(ehCancelado)
    .sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime())
    .map((a) => ({ appt: a, top: topDe(new Date(a.dataHora)), height: ALTURA_CANCELADO }));
  const result: PlacedCard[] = [];
  let grupo: typeof itens = [];
  let fimGrupo = -Infinity;
  const fechar = () => {
    const largura = 100 / grupo.length;
    grupo.forEach((it, i) => result.push({ ...it, leftPct: i * largura, widthPct: largura }));
  };
  for (const it of itens) {
    if (grupo.length && it.top >= fimGrupo) {
      fechar();
      grupo = [];
      fimGrupo = -Infinity;
    }
    grupo.push(it);
    fimGrupo = Math.max(fimGrupo, it.top + it.height);
  }
  if (grupo.length) fechar();
  return result;
}

/**
 * Posiciona uma lista de agendamentos numa timeline (top/height em px e
 * left/width em %), dividindo a largura quando há sobreposição. Compartilhado
 * entre o grid de 1 profissional (`GridView`) e o grid multi-profissional.
 * Os cancelados vêm primeiro (desenhados por baixo) e não dividem a largura dos ativos.
 * Exceção: enquanto há devolução pendente, o cancelado fica ao lado de quem ocupou o
 * horário; por baixo, a clínica não alcançaria o menu para registrar a devolução.
 */
export function placeAppointments(
  appointments: AppointmentModel[],
  hourHeight: number,
  startHour: number = GRID_START_HOUR,
  /** Altura mínima do cartão (px). A tela cheia passa 0: o cartão tem a altura da duração. */
  alturaMinima = 140
): PlacedCard[] {
  const result: PlacedCard[] = posicionarCancelados(appointments.filter((a) => !temDevolucaoPendente(a)), (d) =>
    (((d.getHours() - startHour) * 60 + d.getMinutes()) / 60) * hourHeight,
  );
  const ativos = appointments.filter((a) => !ehCancelado(a) || temDevolucaoPendente(a));
  if (ativos.length === 0) return result;
  // O cancelado ocupa só a altura da faixa dele, não a duração do serviço.
  const minutosDe = (x: AppointmentModel) =>
    ehCancelado(x) ? (ALTURA_CANCELADO / hourHeight) * 60 : x.servicoDuracao ?? 60;
  const sorted = [...ativos].sort((a, b) => {
    const sa = new Date(a.dataHora).getTime();
    const sb = new Date(b.dataHora).getTime();
    if (sa !== sb) return sa - sb;
    return minutosDe(b) - minutosDe(a);
  });
  const endOf = (x: AppointmentModel) =>
    new Date(x.dataHora).getTime() + minutosDe(x) * 60_000;

  const clusters: AppointmentModel[][] = [];
  let current: AppointmentModel[] = [];
  let clusterEnd = -Infinity;
  for (const a of sorted) {
    const start = new Date(a.dataHora).getTime();
    if (start < clusterEnd + 5 * 60_000) {
      current.push(a);
      clusterEnd = Math.max(clusterEnd, endOf(a));
    } else {
      if (current.length) clusters.push(current);
      current = [a];
      clusterEnd = endOf(a);
    }
  }
  if (current.length) clusters.push(current);

  for (const cluster of clusters) {
    const columns: AppointmentModel[][] = [];
    const colOf = new Map<string, number>();
    for (const a of cluster) {
      const start = new Date(a.dataHora).getTime();
      let placed = false;
      for (let c = 0; c < columns.length; c++) {
        const last = columns[c][columns[c].length - 1];
        if (endOf(last) <= start) {
          columns[c].push(a);
          colOf.set(a.id, c);
          placed = true;
          break;
        }
      }
      if (!placed) {
        columns.push([a]);
        colOf.set(a.id, columns.length - 1);
      }
    }
    const cols = columns.length;
    for (const a of cluster) {
      const start = new Date(a.dataHora);
      const minutesFromTop = (start.getHours() - startHour) * 60 + start.getMinutes();
      const top = (minutesFromTop / 60) * hourHeight;
      const height = ehCancelado(a) ? ALTURA_CANCELADO : Math.max(alturaMinima, (minutosDe(a) / 60) * hourHeight);
      const idx = colOf.get(a.id) ?? 0;
      const widthPct = 100 / cols;
      const leftPct = idx * widthPct;
      result.push({ appt: a, top, height, leftPct, widthPct });
    }
  }
  return result;
}

/** Pico de agendamentos numa mesma hora → altura da linha de hora (px). */
export function computeHourHeight(appointments: AppointmentModel[]): number {
  const ativos = semCancelados(appointments);
  if (ativos.length === 0) return 120;
  const counts = new Map<number, number>();
  for (const a of ativos) {
    const h = new Date(a.dataHora).getHours();
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  const max = Math.max(...counts.values());
  if (max >= 3) return 250;
  if (max >= 2) return 185;
  return 140;
}

/** Calcula a faixa de almoço (top/height px) a partir do LunchTime. */
export function lunchSlotOf(
  lunch: LunchTime | null,
  hourHeight: number,
  startHour: number = GRID_START_HOUR
) {
  if (!lunch) return null;
  const startMinutes = (lunch.inicio.h - startHour) * 60 + lunch.inicio.m;
  const endMinutes = (lunch.fim.h - startHour) * 60 + lunch.fim.m;
  if (startMinutes < 0 || endMinutes <= startMinutes) return null;
  return {
    top: (startMinutes / 60) * hourHeight,
    height: ((endMinutes - startMinutes) / 60) * hourHeight,
  };
}

/**
 * Faixa de horas da grade: o funcionamento da clínica no dia (ou 8–21), crescida
 * para nunca cortar um atendimento que caia fora do expediente.
 */
export function faixaDeHoras(
  openHour: number | null | undefined,
  closeHour: number | null | undefined,
  appointments: AppointmentModel[]
): { startHour: number; endHour: number } {
  let s = openHour ?? GRID_START_HOUR;
  let e = closeHour ?? GRID_END_HOUR;
  for (const a of appointments) {
    const d = new Date(a.dataHora);
    const end = new Date(d.getTime() + (a.servicoDuracao ?? 60) * 60_000);
    s = Math.min(s, d.getHours());
    e = Math.max(e, end.getHours() + (end.getMinutes() > 0 ? 1 : 0));
  }
  if (e <= s) e = s + 1;
  return { startHour: s, endHour: e };
}

/** Tela cheia: altura de uma hora (px) para todas as horas caberem na altura medida. */
export function alturaDaHora(alturaPx: number, totalHoras: number): number {
  return Math.max(16, Math.floor(alturaPx / Math.max(1, totalHoras)));
}

/** Tela cheia: altura do cartão completo da grade, na versão compacta (hora, status, serviço e pacote). */
export const ALTURA_CARTAO = 96;
/** Tela cheia: altura de uma hora sem atendimento quando o dia não cabe na tela. */
export const HORA_VAZIA = 28;

export interface EixoHoras {
  startHour: number;
  /** Altura de cada hora (px), da primeira à última. */
  alturas: number[];
  /** Onde cada hora começa (px). */
  tops: number[];
  total: number;
  /** O dia não coube na altura da tela: a grade rola para baixo. */
  rola: boolean;
  /** Posição (px) de um horário na grade. */
  y: (d: Date) => number;
}

/**
 * Régua da tela cheia. A hora com atendimento tem a altura do cartão
 * (ALTURA_CARTAO), sem espaço em branco dentro dele; as horas vazias dividem o
 * resto da tela, nunca abaixo de HORA_VAZIA (aí a grade rola para baixo). Sem
 * atendimento, ou com todas as horas ocupadas, as horas dividem a tela por igual.
 * O atendimento conta pelo cartão, não só pela duração: ocupa ao menos 1 h a
 * partir do início, para um de 30 min no meio da hora caber inteiro.
 */
export function eixoDasHoras(
  startHour: number,
  endHour: number,
  appointments: AppointmentModel[],
  alturaDisponivel: number
): EixoHoras {
  const n = Math.max(1, endHour - startHour);
  const igual = Math.floor(alturaDisponivel / n);
  const ocupada = new Array<boolean>(n).fill(false);
  for (const a of semCancelados(appointments)) {
    const ini = new Date(a.dataHora);
    const minIni = (ini.getHours() - startHour) * 60 + ini.getMinutes();
    const minFim = minIni + Math.max(a.servicoDuracao ?? 60, 60);
    for (let h = Math.max(0, Math.floor(minIni / 60)); h < Math.min(n, Math.ceil(minFim / 60)); h++) ocupada[h] = true;
  }
  const nOcupadas = ocupada.filter(Boolean).length;
  const nVazias = n - nOcupadas;
  let alturas: number[];
  if (nOcupadas === 0) {
    alturas = new Array(n).fill(Math.max(HORA_VAZIA, igual));
  } else if (nVazias === 0) {
    alturas = new Array(n).fill(Math.max(ALTURA_CARTAO, igual));
  } else {
    const vazia = Math.max(HORA_VAZIA, Math.floor((alturaDisponivel - nOcupadas * ALTURA_CARTAO) / nVazias));
    alturas = ocupada.map((o) => (o ? ALTURA_CARTAO : vazia));
  }
  const tops: number[] = [];
  let acc = 0;
  for (const h of alturas) {
    tops.push(acc);
    acc += h;
  }
  const y = (d: Date) => {
    const min = (d.getHours() - startHour) * 60 + d.getMinutes();
    if (min <= 0) return 0;
    const h = Math.floor(min / 60);
    if (h >= n) return acc;
    return tops[h] + ((min % 60) / 60) * alturas[h];
  };
  return { startHour, alturas, tops, total: acc, rola: acc > alturaDisponivel, y };
}

/**
 * Posiciona os cartões na régua da tela cheia: do início do atendimento até o fim
 * dele ou o cartão inteiro, o que for maior. Cartões que se cobririam ficam lado a lado.
 * Os cancelados vêm primeiro, por baixo, e não contam para a régua nem para a largura.
 */
export function posicionarNoEixo(appointments: AppointmentModel[], eixo: EixoHoras): PlacedCard[] {
  const itens = semCancelados(appointments)
    .sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime())
    .map((a) => {
      const ini = new Date(a.dataHora);
      const top = eixo.y(ini);
      const fim = eixo.y(new Date(ini.getTime() + (a.servicoDuracao ?? 60) * 60_000));
      return { appt: a, top, height: Math.max(ALTURA_CARTAO, fim - top) };
    });
  const result: PlacedCard[] = posicionarCancelados(appointments, eixo.y);
  let grupo: typeof itens = [];
  let fimGrupo = -Infinity;
  const fechar = () => {
    const colunas: number[] = [];
    const colDe = grupo.map((it) => {
      let c = colunas.findIndex((fim) => fim <= it.top);
      if (c === -1) c = colunas.push(0) - 1;
      colunas[c] = it.top + it.height;
      return c;
    });
    const largura = 100 / colunas.length;
    grupo.forEach((it, i) => result.push({ ...it, leftPct: colDe[i] * largura, widthPct: largura }));
  };
  for (const it of itens) {
    if (grupo.length && it.top >= fimGrupo) {
      fechar();
      grupo = [];
      fimGrupo = -Infinity;
    }
    grupo.push(it);
    fimGrupo = Math.max(fimGrupo, it.top + it.height);
  }
  if (grupo.length) fechar();
  return result;
}
