import { useMemo } from 'react';
import { activityDisplayDescription, type DashboardAtividade } from '@/repositories/dashboard';
import { ActivityTypeIcon } from '@/components/common/ActivityTypeIcon';
import { useT } from '@/i18n';

/**
 * Linha de atividade da clínica (Painel e tela Atividades). Usar dentro de
 * `overflow-hidden rounded-2xl bg-bg-card shadow-card`: as linhas se dividem sozinhas.
 */
export function ActivityRow({
  a,
  quando,
  apoio,
  novo,
  onClick,
}: {
  a: DashboardAtividade;
  /** Hora ou tempo relativo, à direita do título. */
  quando: string;
  /** Linha extra embaixo (quem fez). */
  apoio?: string;
  /** Ainda não vista: ponto dourado ao lado da hora. */
  novo?: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const description = useMemo(() => activityDisplayDescription(a), [a]);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-3 border-b border-divider/60 p-4 text-left transition last:border-b-0 hover:bg-bg"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <ActivityTypeIcon tipo={a.tipo} metadata={a.metadata} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-base font-bold leading-snug text-primary">{a.titulo}</p>
          <span className="inline-flex shrink-0 items-center gap-2">
            {novo && <span className="h-2 w-2 rounded-full bg-accent" role="img" aria-label={t('admin.act.new')} />}
            <span className="num text-xs text-ink-muted">{quando}</span>
          </span>
        </div>
        <p className="line-clamp-2 text-sm text-ink-muted">{description}</p>
        {apoio && <p className="mt-1 text-xs text-ink-muted">{apoio}</p>}
      </div>
    </button>
  );
}
