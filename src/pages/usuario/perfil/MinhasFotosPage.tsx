import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, Images } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fotosAntesDepoisRepo } from '@/repositories';
import type { FotoSessaoModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';

const EMPTY: FotoSessaoModel[] = [];


export default function MinhasFotosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'fotos', userId],
    enabled: !!userId,
    queryFn: () => fotosAntesDepoisRepo.listByClient(userId as string),
  });

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.fotos.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<Images />} title={t('cli.fotos.emptyTitle')} description={t('cli.fotos.emptyDesc')} />
          ) : (
            <div className="space-y-3">
              {items.map((s) => {
                const capa = (s.arquivos ?? []).find((a) => a.url)?.url ?? null;
                return (
                  <button
                    key={s.id}
                    onClick={() => navigate(`/minha-foto/${s.id}`)}
                    className="flex w-full items-center gap-4 rounded-[20px] bg-white p-4 text-left transition hover:shadow-elev border border-accent/10 shadow-card"
                  >
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-primary/10 text-primary">
                      {capa ? (
                        <img src={capa} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Images className="h-6 w-6" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg font-bold text-primary">{s.titulo}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-primary/60">
                        {s.regiao && <span>{s.regiao}</span>}
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3 w-3" />{dateBR(s.dataSessao ?? s.criadoEm)}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-accent-bright" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
