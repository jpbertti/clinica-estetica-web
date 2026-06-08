import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ChevronLeft, RefreshCw } from 'lucide-react';
import {
  runAllChecks,
  overallState,
  type ComponentHealth,
  type HealthState,
} from '@/features/status/health';
import { useT, useI18n } from '@/i18n';

const DOT: Record<HealthState, string> = {
  ok: 'bg-status-success',
  degraded: 'bg-status-warning',
  down: 'bg-status-error',
  unknown: 'bg-ink-muted',
};

const BANNER: Record<HealthState, string> = {
  ok: 'border-status-success/30 bg-soft-green text-primary',
  degraded: 'border-status-warning/30 bg-status-warning-light text-status-warning',
  down: 'border-status-error/30 bg-status-error-light text-status-error',
  unknown: 'border-divider bg-white text-ink-muted',
};

export default function StatusPage() {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [items, setItems] = useState<ComponentHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await runAllChecks();
      setItems(res);
      setCheckedAt(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const overall = overallState(items);
  const overallKey = items.length === 0 ? 'unknown' : overall;

  const componentLabel = (key: ComponentHealth['key']) =>
    t(`status.comp.${key}`);
  const stateLabel = (s: HealthState) => t(`status.state.${s}`);

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-divider bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link
            to="/login"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            <ChevronLeft className="h-4 w-4" /> {t('common.voltar')}
          </Link>
          <span className="ml-auto inline-flex items-center gap-2 text-primary">
            <Activity className="h-5 w-5" />
            <span className="font-display text-lg font-bold">{t('status.title')}</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        {/* Banner geral */}
        <div className={`flex items-center gap-3 rounded-2xl border px-5 py-4 ${BANNER[overallKey]}`}>
          <span className={`h-3 w-3 shrink-0 rounded-full ${DOT[overallKey]}`} />
          <div className="flex-1">
            <p className="font-display text-lg font-bold">
              {loading && items.length === 0 ? t('status.checking') : t(`status.overall.${overallKey}`)}
            </p>
            {checkedAt && (
              <p className="text-xs opacity-80">
                {t('status.lastCheck')}{' '}
                {new Intl.DateTimeFormat(lang, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }).format(checkedAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('status.recheck')}
          </button>
        </div>

        {/* Componentes */}
        <ul className="mt-6 space-y-3">
          {items.map((it) => (
            <li
              key={it.key}
              className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 shadow-card"
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${DOT[it.result.state]}`} />
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-primary">{componentLabel(it.key)}</p>
                <p className="text-xs text-ink-muted">{t(`status.desc.${it.key}`)}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold text-primary">{stateLabel(it.result.state)}</p>
                {it.result.ms != null && (
                  <p className="text-[11px] text-ink-muted">{it.result.ms} ms</p>
                )}
              </div>
            </li>
          ))}
        </ul>

        {/* Nota honesta sobre limitação */}
        <p className="mt-6 text-xs leading-relaxed text-ink-muted">{t('status.note')}</p>
      </main>
    </div>
  );
}
