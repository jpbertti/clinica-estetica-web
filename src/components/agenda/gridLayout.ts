import { PROF_PALETTE as PROF_TONES } from '@/theme/tokens';
/**
 * Lógica pura (sem JSX) da timeline da agenda: constantes de horário, tipos,
 * paleta de cor por profissional e cálculo de posição dos cards. Fica num
 * arquivo separado de `AgendaViews.tsx` para não misturar utilitários com
 * componentes (mantém o Fast Refresh feliz) e poder ser reusada pelo grid de
 * 1 profissional e pelo grid multi-profissional.
 */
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

/**
 * Posiciona uma lista de agendamentos numa timeline (top/height em px e
 * left/width em %), dividindo a largura quando há sobreposição. Compartilhado
 * entre o grid de 1 profissional (`GridView`) e o grid multi-profissional.
 */
export function placeAppointments(
  appointments: AppointmentModel[],
  hourHeight: number,
  startHour: number = GRID_START_HOUR,
  /** Altura mínima do cartão (px). A tela cheia passa 0: o cartão tem a altura da duração. */
  alturaMinima = 140
): PlacedCard[] {
  if (appointments.length === 0) return [];
  const sorted = [...appointments].sort((a, b) => {
    const sa = new Date(a.dataHora).getTime();
    const sb = new Date(b.dataHora).getTime();
    if (sa !== sb) return sa - sb;
    return (b.servicoDuracao ?? 60) - (a.servicoDuracao ?? 60);
  });
  const endOf = (x: AppointmentModel) =>
    new Date(x.dataHora).getTime() + (x.servicoDuracao ?? 60) * 60_000;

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

  const result: PlacedCard[] = [];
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
      const height = Math.max(alturaMinima, ((a.servicoDuracao ?? 60) / 60) * hourHeight);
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
  if (appointments.length === 0) return 120;
  const counts = new Map<number, number>();
  for (const a of appointments) {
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

/** Tela cheia: quanto do cartão aparece, conforme a altura que ele tem. */
export function tamanhoDoCartao(alturaPx: number): 'linha' | 'duas' | 'cheio' {
  if (alturaPx < 34) return 'linha';
  if (alturaPx < 56) return 'duas';
  return 'cheio';
}
