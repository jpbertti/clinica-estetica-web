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

/** Dia aberto: a config existe e não está marcada `fechado === true` (null/false = aberto). */
export const diaAberto = <T extends { fechado?: boolean | null }>(cfg: T | null | undefined): cfg is T =>
  !!cfg && cfg.fechado !== true;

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

/** Linha de horário como vem do banco (expediente, almoço ou clínica). */
export interface HorarioSalvo {
  dia_semana: number;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  fechado?: boolean | null;
  ativo?: boolean | null;
}

/**
 * Expediente da profissional nos 7 dias (domingo a sábado), como a agenda da cliente usa:
 * dia salvo vale o que foi salvo; dia sem registro segue o horário da clínica naquele dia
 * (e fica desligado se a clínica fecha ou não tem horário).
 */
export function semanaExpediente(salvos: HorarioSalvo[], clinica: Record<number, HorarioSalvo>): LinhaDia[] {
  const porDia = new Map(salvos.map((r) => [r.dia_semana, r]));
  return Array.from({ length: 7 }, (_, d) => {
    const r = porDia.get(d);
    if (r) return { diaSemana: d, inicio: trimSec(r.hora_inicio) || '08:00', fim: trimSec(r.hora_fim) || '18:00', ligado: !r.fechado };
    const c = clinica[d];
    return {
      diaSemana: d,
      inicio: trimSec(c?.hora_inicio) || '08:00',
      fim: trimSec(c?.hora_fim) || '18:00',
      ligado: !!c && !c.fechado,
    };
  });
}

/** Almoço nos 7 dias: a agenda só faz pausa no que foi salvo e está ativo; sem registro, sem pausa. */
export function semanaAlmoco(salvos: HorarioSalvo[]): LinhaDia[] {
  const porDia = new Map(salvos.map((r) => [r.dia_semana, r]));
  return Array.from({ length: 7 }, (_, d) => {
    const r = porDia.get(d);
    return { diaSemana: d, inicio: trimSec(r?.hora_inicio) || '12:00', fim: trimSec(r?.hora_fim) || '13:00', ligado: !!r?.ativo };
  });
}

/** Dias em que a clínica abre, a partir do horário dela. */
export const diasAbertos = (clinica: Record<number, HorarioSalvo>) =>
  new Set(Object.values(clinica).filter((c) => c && !c.fechado).map((c) => c.dia_semana));
