import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ban, FileSignature, PenLine, Sparkles, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { termosAssinadosRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { LinhaResumo } from '@/components/common/LinhaResumo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import type { TermoAssinadoModel } from '@/types/models';
import { TermoPrint } from '@/features/termos/components/TermoPrint';
import { dataHoraCurta } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export default function ClienteTermoPage() {
  const { termoId = '' } = useParams<{ termoId: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { nomeComercial, logoUrl } = useAppConfig();
  const [termo, setTermo] = useState<TermoAssinadoModel | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    termosAssinadosRepo
      .getById(termoId)
      .then((r) => { if (!cancel) setTermo(r); })
      .catch((e: unknown) => { if (!cancel) toast.error(humanizeError(e, t('appCliente.termoView.loadError'))); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [termoId, t]);

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={termo?.titulo ?? t('appCliente.termoView.title')} className="mb-0" />

        {loading ? (
          <div className="space-y-4 py-6">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-80 w-full rounded-2xl" />
          </div>
        ) : !termo ? (
          <div className="py-6">
            <EmptyState icon={<FileSignature />} title={t('appCliente.termoView.notFound')} />
          </div>
        ) : (
          <div className="space-y-8 py-6">
            {termo.invalidadoEm && (
            <div role="status" className="flex items-start gap-3 rounded-2xl bg-status-error-light p-4">
              <Ban className="mt-0.5 h-5 w-5 shrink-0 text-status-error" />
              <div className="text-sm text-ink">
                <p className="font-semibold text-status-error">{t('termo.invalidated')} {dataHoraCurta(termo.invalidadoEm, lang)}</p>
                {termo.motivoInvalidacao && <p>{t('termo.invalidatedReason')}: {termo.motivoInvalidacao}</p>}
              </div>
            </div>
          )}
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {termo.servicoNome && (
                <LinhaResumo icone={<Sparkles />} label={t('comum.atendimento')} valor={termo.servicoNome} destaque />
              )}
              {termo.profissionalNome && (
                <LinhaResumo icone={<UserRound />} label={t('comum.profissional')} valor={termo.profissionalNome} destaque />
              )}
              <LinhaResumo
                icone={<PenLine />}
                label={t('appCliente.termoView.signedAt')}
                valor={dataHoraCurta(termo.assinadoEm, lang)}
                num
              />
            </div>

            <section>
              <p className="eyebrow">{t('appCliente.termoView.docEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.termoView.docTitle')}</h2>
              <article className="mt-4 rounded-2xl bg-bg-card p-5 shadow-card md:p-8">
                <div className="whitespace-pre-wrap text-base leading-relaxed text-ink">{termo.conteudoSnapshot}</div>

                <div className="mt-8 border-t border-divider pt-6">
                  <p className="eyebrow-sm">{t('appCliente.termoView.signatureAlt')}</p>
                  <img
                    loading="lazy"
                    decoding="async"
                    src={termo.assinaturaImagem}
                    alt={t('appCliente.termoView.signatureAlt')}
                    className="mt-2 h-24 max-w-full object-contain"
                  />
                  <p className="mt-1 max-w-xs border-t border-ink/40 pt-2 text-base font-semibold text-ink">
                    {termo.assinanteNome}
                  </p>
                </div>
              </article>
            </section>

            <Button variant="outline" size="lg" className="w-full" onClick={() => window.print()}>
              {t('agendamentoDetalhe.print')}
            </Button>
          </div>
        )}
      </div>

      {termo && (
        <TermoPrint
          titulo={termo.titulo}
          conteudo={termo.conteudoSnapshot}
          assinanteNome={termo.assinanteNome}
          assinaturaImagem={termo.assinaturaImagem}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          assinadoEm={termo.assinadoEm}
        />
      )}
    </div>
  );
}
