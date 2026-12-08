// Aba "Pacotes": pacotes de tratamento da clínica.
import type { PacoteTemplateModel } from '@/types/models';
import { useT } from '@/i18n';
import { PackageCard } from './CartoesServicos';

export function PacotesTab({
  pacotes,
  pacotePromoIds,
  onAbrir,
}: {
  pacotes: PacoteTemplateModel[];
  pacotePromoIds: Set<string>;
  onAbrir: (p: PacoteTemplateModel) => void;
}) {
  const t = useT();
  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      <h2
        className="font-display text-2xl font-bold md:text-3xl text-primary"
      >
        {t('appCliente.svcs.treatmentPackages')}
      </h2>

      <div className="mt-6">
        {pacotes.length === 0 ? (
          <p className="text-sm text-ink/40">{t('appCliente.svcs.noPackages')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {pacotes.map((p) => (
              <PackageCard
                key={p.id}
                pacote={p}
                isVinculadoPromocao={pacotePromoIds.has(p.id)}
                onClick={() => onAbrir(p)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
