import { Star, User } from 'lucide-react';
import type { EvaluationModel } from '@/types/models';
import { COLOR_ACCENT } from '@/theme/tokens';
import { useT, useI18n } from '@/i18n';
import { formatarNota } from '@/utils/clinicasLista';
import type { ResumoNota } from './NotaClinica';

function Stars({ nota }: { nota: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className="h-4 w-4 text-accent-bright"
          fill={i < nota ? COLOR_ACCENT : 'none'}
        />
      ))}
    </div>
  );
}

export function AvaliacoesTab({
  loading,
  avaliacoes,
  resumo,
}: {
  loading: boolean;
  /** As mais recentes (a consulta traz no máximo 50). */
  avaliacoes: EvaluationModel[];
  /** Média e total de todas, os mesmos números da lista de clínicas. */
  resumo: ResumoNota | null;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const calculada =
    avaliacoes.length > 0
      ? avaliacoes.reduce((acc, a) => acc + (a.nota ?? 0), 0) / avaliacoes.length
      : 0;
  const temResumo = resumo != null && resumo.nota != null && resumo.avaliacoes > 0;
  const media = temResumo ? (resumo.nota as number) : calculada;
  const total = temResumo ? resumo.avaliacoes : avaliacoes.length;

  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      <h2 className="font-display text-2xl font-bold md:text-3xl text-primary">
        {t('appCliente.svcs.tabReviews')}
      </h2>
      {total > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <span className="font-display text-2xl font-bold text-primary">
            {formatarNota(media, lang)}
          </span>
          <Stars nota={Math.round(media)} />
          <span className="text-sm text-ink-muted">
            ({total} {total === 1 ? t('appCliente.svcs.reviewSingular') : t('appCliente.svcs.reviewPlural')})
          </span>
        </div>
      )}
      {!loading && avaliacoes.length > 0 && total > avaliacoes.length && (
        <p className="mt-1 text-xs text-ink-muted">
          {t('appCliente.svcs.reviewsRecentes', { n: avaliacoes.length })}
        </p>
      )}

      <div className="mt-6 space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-24 rounded-2xl" />
          ))
        ) : avaliacoes.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/40">
            {t('appCliente.svcs.noReviews')}
          </p>
        ) : (
          avaliacoes.map((a) => (
            <div key={a.id} className="rounded-[16px] bg-bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full">
                  {a.clientAvatarUrl ? (
                    <img loading="lazy" decoding="async" src={a.clientAvatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center bg-primary/10"
                    >
                      <User className="h-5 w-5 text-primary" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="font-display text-sm font-bold text-primary">
                      {a.clientName ?? t('comum.cliente')}
                    </p>
                    {a.criadoEm && (
                      <span className="text-xs text-ink-muted">
                        {new Date(a.criadoEm).toLocaleDateString(lang)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1">
                    <Stars nota={a.nota} />
                  </div>
                  {a.comentario && (
                    <p className="mt-2 text-sm leading-snug text-ink/80">{a.comentario}</p>
                  )}
                  {a.serviceName && (
                    <p className="mt-1.5 text-xs font-semibold text-accent">
                      {a.serviceName}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
