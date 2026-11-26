/** Utilidades das telas de horário (sem componentes, para não atrapalhar o fast refresh). */

export const DIA_KEYS = ['day.full.0', 'day.full.1', 'day.full.2', 'day.full.3', 'day.full.4', 'day.full.5', 'day.full.6'];

export interface LinhaDia {
  diaSemana: number;
  inicio: string;
  fim: string;
  ligado: boolean;
  /** Quando preenchido, o dia fica desligado e travado com esse motivo (ex.: "Clínica fechada"). */
  travado?: string | null;
}

export const trimSec = (t: string | null | undefined) => (t ?? '').slice(0, 5);

export const toMin = (t: string) => {
  if (!t) return 0;
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
};

export function hojeIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dataBR(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** Confere se algum dia ligado termina antes de começar. Devolve o nome do dia com erro. */
export function diaComHorarioInvalido(linhas: LinhaDia[], t: (k: string) => string): string | null {
  const ruim = linhas.find((l) => l.ligado && !l.travado && toMin(l.fim) <= toMin(l.inicio));
  return ruim ? t(DIA_KEYS[ruim.diaSemana]) : null;
}
