import { User } from 'lucide-react';
import type { ProfessionalModel } from '@/types/models';
import { COLOR_ACCENT } from '@/theme/tokens';
import { useT } from '@/i18n';

export function ProfissionaisTab({
  loading,
  profissionais,
}: {
  loading: boolean;
  profissionais: ProfessionalModel[];
}) {
  const t = useT();
  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      <h2 className="font-display text-2xl font-bold md:text-3xl text-primary">
        {t('appCliente.svcs.ourProfessionals')}
      </h2>

      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-48 rounded-2xl" />
            ))}
          </div>
        ) : profissionais.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/40">
            {t('appCliente.svcs.noProfsRegistered')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {profissionais.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-4 rounded-[16px] bg-bg-card p-4 shadow-card"
              >
                <div
                  className="h-20 w-20 shrink-0 overflow-hidden rounded-full"
                  style={{ border: `2px solid ${COLOR_ACCENT}` }}
                >
                  {p.avatarUrl ? (
                    <img loading="lazy" decoding="async" src={p.avatarUrl} alt={p.nomeCompleto} className="h-full w-full object-cover" />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center bg-primary/10"
                    >
                      <User className="h-8 w-8 text-primary" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="font-display text-lg font-bold leading-tight md:text-xl text-primary"
                  >
                    {p.nomeCompleto}
                  </p>
                  <p
                    className="eyebrow-sm mt-1"
                  >
                    {p.cargo || t('reserva.specialist')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
