import { Check } from 'lucide-react';
import type { CicloCobranca, PlanoModel } from '@/types/models';
import { Badge } from '@/components/ui/Badge';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const MESES: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };

/**
 * Cartão de plano escolhível (rádio): cadastro da clínica e troca de plano.
 * Nome em verde, preço em tinta, recursos com ✓. `atual` mostra o selo "Plano atual".
 */
export function PlanoCard({
  plano,
  cycle,
  price,
  selected,
  onSelect,
  atual = false,
  coluna = false,
  destaque,
}: {
  plano: PlanoModel;
  cycle: CicloCobranca;
  price: { mensal: number; original: number | null };
  selected: boolean;
  onSelect: () => void;
  atual?: boolean;
  /** Em coluna (planos lado a lado no computador): preço embaixo do nome e recursos numa lista só. */
  coluna?: boolean;
  /** Selo no topo do cartão em coluna (ex.: "Mais popular"). */
  destaque?: string;
}) {
  const t = useT();
  const hasPromo = price.original != null && price.original > price.mensal;
  const total = price.mensal * MESES[cycle];
  const radio = (
    <span
      aria-hidden
      className={cn(
        'mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-fast',
        selected ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card',
      )}
    >
      {selected && <Check className="h-3 w-3" />}
    </span>
  );
  const recursos = (extra: string) =>
    plano.recursos.length > 0 && (
      <ul className={cn('mt-3 grid grid-cols-1 gap-x-4 gap-y-1 border-t border-divider pt-3', extra)}>
        {plano.recursos.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-ink">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span className="leading-snug">{r}</span>
          </li>
        ))}
      </ul>
    );

  if (coluna) {
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className={cn(
          'press relative flex h-full w-full flex-col rounded-2xl border bg-bg-card p-5 text-left shadow-card transition-colors duration-fast lg:p-6',
          selected ? 'border-primary ring-[3px] ring-primary/15' : 'border-divider hover:border-primary/40',
        )}
      >
        {destaque && (
          <span className="badge absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap bg-primary text-white shadow-card">{destaque}</span>
        )}
        <div className="flex items-start justify-between gap-3">
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold text-primary">
            {plano.nome}
            {atual && <Badge tone="info">{t('assinar.currentPlan')}</Badge>}
          </p>
          {radio}
        </div>
        {plano.descricao && <p className="mt-1 text-sm text-ink-muted">{plano.descricao}</p>}
        <div className="mt-4">
          {hasPromo && <p className="num text-xs text-ink-muted line-through">{moeda(price.original!)}</p>}
          <p className="text-ink">
            <span className="num font-display text-3xl font-bold">{moeda(price.mensal)}</span>
            <span className="text-sm text-ink-muted">{t('cadastroClinica.perMonth')}</span>
          </p>
          <p className="mt-1 min-h-[1rem] text-xs text-ink-muted">
            {cycle !== 'mensal' && (
              <>
                {cycle === 'semestral' ? t('landing.plans.billedSemiannually') : t('landing.plans.billedAnnually')}{' '}
                <span className="num">{moeda(total)}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex-1">{recursos('mt-4 pt-4')}</div>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'press block w-full rounded-2xl border bg-bg-card p-5 text-left shadow-card transition-colors duration-fast',
        selected ? 'border-primary ring-[3px] ring-primary/15' : 'border-divider hover:border-primary/40',
      )}
    >
      <div className="flex items-start gap-3">
        {radio}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold text-primary">
              {plano.nome}
              {atual && <Badge tone="info">{t('assinar.currentPlan')}</Badge>}
            </p>
            <p className="shrink-0 text-ink">
              <span className="num text-xl font-bold">{moeda(price.mensal)}</span>
              <span className="text-sm text-ink-muted">{t('cadastroClinica.perMonth')}</span>
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            {plano.descricao ? <p className="text-sm text-ink-muted">{plano.descricao}</p> : <span />}
            {hasPromo && <p className="num shrink-0 text-xs text-ink-muted line-through">{moeda(price.original!)}</p>}
          </div>
          {cycle !== 'mensal' && (
            <p className="mt-1 text-xs text-ink-muted">
              {cycle === 'semestral' ? t('landing.plans.billedSemiannually') : t('landing.plans.billedAnnually')}{' '}
              <span className="num">{moeda(total)}</span>
            </p>
          )}
          {recursos('sm:grid-cols-2')}
        </div>
      </div>
    </button>
  );
}
