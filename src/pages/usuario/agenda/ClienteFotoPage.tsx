import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays, Camera, MapPin, Sparkles, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { fotosAntesDepoisRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { LinhaResumo } from '@/components/common/LinhaResumo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import type { FotoSessaoModel } from '@/types/models';
import { FotosGaleria } from '@/features/fotos/components/FotosGaleria';
import { FotosPrint } from '@/features/fotos/components/FotosPrint';
import { dataCurta } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export default function ClienteFotoPage() {
  const { sessaoId = '' } = useParams<{ sessaoId: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { nomeComercial, logoUrl } = useAppConfig();
  const [sessao, setSessao] = useState<FotoSessaoModel | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    fotosAntesDepoisRepo
      .getById(sessaoId)
      .then((s) => { if (!cancel) setSessao(s); })
      .catch((e: unknown) => { if (!cancel) toast.error(humanizeError(e, t('appCliente.fotoView.loadError'))); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [sessaoId, t]);

  const arquivos = sessao?.arquivos ?? [];
  const quando = sessao ? sessao.dataSessao ?? sessao.criadoEm : null;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={sessao?.titulo ?? t('appCliente.fotoView.title')} className="mb-0" />

        {loading ? (
          <div className="space-y-4 py-6">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="aspect-[4/5] w-full rounded-2xl" />
              <Skeleton className="aspect-[4/5] w-full rounded-2xl" />
            </div>
          </div>
        ) : !sessao ? (
          <div className="py-6">
            <EmptyState icon={<Camera />} title={t('appCliente.fotoView.notFound')} />
          </div>
        ) : (
          <div className="space-y-8 py-6">
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {sessao.servicoNome && (
                <LinhaResumo icone={<Sparkles />} label={t('comum.atendimento')} valor={sessao.servicoNome} destaque />
              )}
              {sessao.regiao && <LinhaResumo icone={<MapPin />} label={t('appCliente.fotoView.region')} valor={sessao.regiao} destaque />}
              {sessao.profissionalNome && (
                <LinhaResumo icone={<UserRound />} label={t('comum.profissional')} valor={sessao.profissionalNome} destaque />
              )}
              {quando && <LinhaResumo icone={<CalendarDays />} label={t('agendamentoDetalhe.session')} valor={dataCurta(quando, lang)} num />}
            </div>

            <section>
              <p className="eyebrow">{t('appCliente.fotoView.compareEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.fotoView.compareTitle')}</h2>
              {sessao.descricao && (
                <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-ink">{sessao.descricao}</p>
              )}
              <div className="mt-4">
                <FotosGaleria arquivos={arquivos} />
              </div>
            </section>

            <Button variant="outline" size="lg" className="w-full" onClick={() => window.print()}>
              {t('agendamentoDetalhe.print')}
            </Button>
          </div>
        )}
      </div>

      {sessao && (
        <FotosPrint
          titulo={sessao.titulo}
          regiao={sessao.regiao}
          dataSessao={sessao.dataSessao}
          antes={arquivos.filter((a) => a.momento === 'antes')}
          depois={arquivos.filter((a) => a.momento === 'depois')}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          criadoEm={sessao.criadoEm}
        />
      )}
    </div>
  );
}
