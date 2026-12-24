import { ArrowRight, Sparkles } from 'lucide-react';
import type { ServiceModel } from '@/types/models';
import { isServicePromo } from '@/types/models';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioProcedimentos = iconeSistema('vazio-procedimentos');

export function SearchResults({
  results,
  searching,
  onSelect,
}: {
  results: ServiceModel[];
  searching: boolean;
  onSelect: (s: ServiceModel) => void;
}) {
  const t = useT();
  if (searching) {
    return (
      <div className="flex justify-center p-4">
        <Spinner className="text-accent-bright" size="sm" />
      </div>
    );
  }
  if (results.length === 0) {
    return (
      <EmptyState variant="compact" icon={<VazioProcedimentos />} title={t('appCliente.svcs.noResults')} />
    );
  }
  return (
    <div
      className="rounded-[15px] bg-bg-card p-3 shadow-elev"
    >
      <ul className="divide-y divide-divider/40">
        {results.map((s) => {
          const promo = isServicePromo(s);
          return (
            <li key={s.id}>
              <button type="button"
                onClick={() => onSelect(s)}
                className="flex w-full items-center gap-3 px-1 py-3 text-left"
              >
                {s.imagemUrl ? (
                  <img loading="lazy" decoding="async" src={s.imagemUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/10">
                    <Sparkles className="h-4 w-4 text-accent-bright" />
                  </span>
                )}
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p
                      className="font-display text-base font-bold text-primary"
                    >
                      {s.nome}
                    </p>
                    {promo && (
                      <span
                        className="rounded px-1 py-0.5 text-xs font-semibold text-white bg-accent/90"
                      >
                        {t('appCliente.svc.offer')}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-primary">
                    {moeda(s.preco)}
                  </p>
                </div>
                <ArrowRight className="h-3 w-3 text-accent-bright" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
