import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export type PeriodKey =
  | 'hoje'
  | 'ontem'
  | 'semana_atual'
  | 'ultima_semana'
  | 'mes_atual'
  | 'mes_passado'
  | 'ano_atual';

export interface PeriodRange {
  key: PeriodKey;
  label: string;
  start: Date;
  end: Date;
}

const LABELS: Record<PeriodKey, string> = {
  hoje: 'Hoje',
  ontem: 'Ontem',
  semana_atual: 'Semana atual',
  ultima_semana: 'Última semana',
  mes_atual: 'Mês atual',
  mes_passado: 'Mês passado',
  ano_atual: 'Ano atual',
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

export function buildRange(key: PeriodKey): PeriodRange {
  const now = new Date();
  let start: Date;
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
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
}: {
  value: PeriodKey;
  onChange: (key: PeriodKey) => void;
}) {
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

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-divider bg-white px-3 py-2 text-sm font-semibold text-primary shadow-card hover:bg-bg"
      >
        <CalendarDays className="h-4 w-4" />
        Período: <span className="text-primary">{LABELS[value]}</span>
        <ChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-divider bg-white py-1 shadow-elev">
          {ORDER.map((k) => (
            <button
              key={k}
              onClick={() => {
                onChange(k);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg',
                value === k && 'font-bold text-primary'
              )}
            >
              {LABELS[k]}
              {value === k && <Check className="ml-auto h-4 w-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
