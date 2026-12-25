import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';

const ITEM_MIN = 40; // largura mínima de um dia (px): 5 dias mesmo num card estreito de celular
const GAP = 8;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Faixa de dias da agenda (DESIGN.md › Faixa de dias): só dias inteiros, quantos couberem,
 * com o dia escolhido no centro e setas para voltar e avançar um dia (passa de um mês para o outro).
 */
export function DayStrip({
  value,
  onChange,
  isUnavailable,
  min,
  travar,
  className,
}: {
  value: Date;
  onChange: (d: Date) => void;
  isUnavailable?: (d: Date) => boolean;
  /** Primeiro dia que pode ser escolhido (ex.: hoje, na reserva do cliente). */
  min?: Date;
  /** Reserva: dia sem vaga não pode ser tocado e as setas pulam para o próximo dia com vaga. */
  travar?: boolean;
  className?: string;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(5);

  // Quantos dias inteiros cabem (sempre ímpar, para o escolhido ficar no meio).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      let n = Math.floor((el.clientWidth + GAP) / (ITEM_MIN + GAP));
      n = Math.max(3, Math.min(9, n));
      if (n % 2 === 0) n -= 1;
      setCount(n);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const half = Math.floor(count / 2);
  const days = Array.from({ length: count }, (_, i) => addDays(value, i - half));
  const today = new Date();
  const antesDoMin = (d: Date) =>
    !!min && new Date(d.getFullYear(), d.getMonth(), d.getDate()) < new Date(min.getFullYear(), min.getMonth(), min.getDate());
  const bloqueado = (d: Date) => antesDoMin(d) || (!!travar && (isUnavailable?.(d) ?? false));
  // Seta: anda um dia; no modo travado, pula até o próximo dia livre (até 60 dias).
  const passo = (dir: 1 | -1) => {
    let d = addDays(value, dir);
    if (travar) {
      for (let i = 0; i < 60 && bloqueado(d); i++) d = addDays(d, dir);
    }
    if (!antesDoMin(d) && !(travar && bloqueado(d))) onChange(d);
  };
  const podeVoltar = !min || !antesDoMin(addDays(value, -1)) && (!travar || Array.from({ length: 60 }, (_, i) => addDays(value, -(i + 1))).some((d) => !bloqueado(d)));

  return (
    <div className={cn('flex items-center gap-1', className)}>
      <button
        type="button"
        onClick={() => passo(-1)}
        disabled={!podeVoltar}
        className="icon-btn press w-8 shrink-0 text-primary disabled:opacity-30"
        aria-label={t('agenda.prevDay')}
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <div
        ref={ref}
        className="grid min-w-0 flex-1 gap-2"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {days.map((day) => {
          const sel = sameDay(day, value);
          const off = isUnavailable?.(day) ?? false;
          // Nome por extenso para o leitor de tela; "qui 24" fica só para os olhos.
          const nome = (
            <span className="sr-only">
              {day.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
          );
          if (bloqueado(day) && !sel) {
            // Reserva: dia passado ou sem vaga fica apagado e não responde ao toque.
            return (
              <button
                key={day.toDateString()}
                type="button"
                disabled
                className="relative flex h-16 flex-col items-center justify-center rounded-2xl border border-transparent text-ink-muted/50"
              >
                {nome}
              <span aria-hidden className="text-xs font-semibold">
                  {day.toLocaleDateString(lang, { weekday: 'short' }).replace('.', '').slice(0, 3)}
                </span>
                <span aria-hidden className="num text-lg font-bold leading-tight line-through decoration-1">{day.getDate()}</span>
              </button>
            );
          }
          return (
            <button
              key={day.toDateString()}
              type="button"
              onClick={() => onChange(day)}
              aria-pressed={sel}
              className={cn(
                'press relative flex h-16 flex-col items-center justify-center rounded-2xl border transition-colors duration-fast',
                sel
                  ? off
                    ? 'border-status-error bg-status-error text-white'
                    : 'border-accent bg-primary text-white shadow-card'
                  : off
                    ? 'border-status-error/30 bg-status-error-light text-status-error'
                    : 'border-divider bg-bg-card text-primary hover:bg-bg',
              )}
            >
              {nome}
              <span aria-hidden className="text-xs font-semibold">
                {day.toLocaleDateString(lang, { weekday: 'short' }).replace('.', '').slice(0, 3)}
              </span>
              <span aria-hidden className="num text-lg font-bold leading-tight">{day.getDate()}</span>
              {off && !sel ? (
                <Lock className="h-2.5 w-2.5" aria-hidden />
              ) : (
                sameDay(day, today) && !sel && <span className="h-1 w-1 rounded-full bg-accent" aria-hidden />
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => passo(1)}
        className="icon-btn press w-8 shrink-0 text-primary"
        aria-label={t('agenda.nextDay')}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
