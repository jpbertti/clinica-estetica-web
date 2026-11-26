import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const LABEL_KEY: Record<PeriodKey, string> = {
  todos: 'period.todos',
  hoje: 'period.hoje',
  ontem: 'period.ontem',
  semana_atual: 'period.semana_atual',
  ultima_semana: 'period.ultima_semana',
  mes_atual: 'period.mes_atual',
  mes_passado: 'period.mes_passado',
  ano_atual: 'period.ano_atual',
  personalizado: 'period.personalizado',
};

export type PeriodKey =
  | 'todos'
  | 'hoje'
  | 'ontem'
  | 'semana_atual'
  | 'ultima_semana'
  | 'mes_atual'
  | 'mes_passado'
  | 'ano_atual'
  | 'personalizado';

export interface PeriodRange {
  key: PeriodKey;
  label: string;
  start: Date;
  end: Date;
}

const LABELS: Record<PeriodKey, string> = {
  todos: 'Todo o período',
  hoje: 'Hoje',
  ontem: 'Ontem',
  semana_atual: 'Semana atual',
  ultima_semana: 'Última semana',
  mes_atual: 'Mês atual',
  mes_passado: 'Mês passado',
  ano_atual: 'Ano atual',
  personalizado: 'Personalizado',
};

const ORDER: PeriodKey[] = [
  'hoje',
  'ontem',
  'semana_atual',
  'ultima_semana',
  'mes_atual',
  'mes_passado',
  'ano_atual',
];

export function buildRange(key: PeriodKey, customStart?: string, customEnd?: string): PeriodRange {
  const now = new Date();
  let start: Date;
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (key === 'personalizado') {
    start = customStart ? new Date(`${customStart}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
    end = customEnd ? new Date(`${customEnd}T23:59:59`) : end;
    return { key, label: LABELS[key], start, end };
  }
  switch (key) {
    case 'hoje':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      break;
    case 'ontem': {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      start = new Date(y.getFullYear(), y.getMonth(), y.getDate());
      end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59);
      break;
    }
    case 'semana_atual': {
      const dow = now.getDay() === 0 ? 7 : now.getDay();
      const monday = new Date(now);
      monday.setDate(now.getDate() - dow + 1);
      start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate());
      break;
    }
    case 'ultima_semana': {
      const dow = now.getDay() === 0 ? 7 : now.getDay();
      const lastMon = new Date(now);
      lastMon.setDate(now.getDate() - dow - 6);
      const lastSun = new Date(lastMon);
      lastSun.setDate(lastMon.getDate() + 6);
      start = new Date(lastMon.getFullYear(), lastMon.getMonth(), lastMon.getDate());
      end = new Date(lastSun.getFullYear(), lastSun.getMonth(), lastSun.getDate(), 23, 59, 59);
      break;
    }
    case 'mes_passado':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      break;
    case 'ano_atual':
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case 'mes_atual':
    default:
      start = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return { key, label: LABELS[key], start, end };
}

export function PeriodFilter({
  value,
  onChange,
  customStart,
  customEnd,
  onCustomChange,
  comTodos = false,
}: {
  value: PeriodKey;
  onChange: (key: PeriodKey) => void;
  /** Datas (yyyy-mm-dd) do período personalizado. */
  customStart?: string;
  customEnd?: string;
  /** Habilita a opção "Personalizado" quando fornecido. */
  onCustomChange?: (start: string, end: string) => void;
  /** Mostra "Todo o período" no topo (sem filtro de datas). */
  comTodos?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const options: PeriodKey[] = [...(comTodos ? ['todos' as PeriodKey] : []), ...ORDER, ...(onCustomChange ? ['personalizado' as PeriodKey] : [])];

  const fmtBR = (ymd: string) => {
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
  };
  const buttonLabel =
    value === 'personalizado' && customStart && customEnd
      ? `${fmtBR(customStart)} – ${fmtBR(customEnd)}`
      : t(LABEL_KEY[value]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${t('period.label')}: ${buttonLabel}`}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-divider bg-bg-card px-4 text-sm font-semibold text-primary shadow-card hover:bg-bg"
      >
        {buttonLabel}
        <ChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
          {options.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                onChange(k);
                if (k !== 'personalizado') setOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg',
                value === k && 'font-bold text-primary'
              )}
            >
              {t(LABEL_KEY[k])}
              {value === k && <Check className="ml-auto h-4 w-4" />}
            </button>
          ))}
          {value === 'personalizado' && onCustomChange && (
            <div className="border-t border-divider px-3 py-2">
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('period.de')}</label>
              <input
                type="date"
                value={customStart ?? ''}
                max={customEnd || undefined}
                onChange={(e) => onCustomChange(e.target.value, customEnd ?? '')}
                className="input-field mb-2"
              />
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('period.ate')}</label>
              <input
                type="date"
                value={customEnd ?? ''}
                min={customStart || undefined}
                onChange={(e) => onCustomChange(customStart ?? '', e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
