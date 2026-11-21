import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, FileSignature, Sparkles } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { termosAssinadosRepo } from '@/repositories';
import type { TermoAssinadoModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';

const EMPTY: TermoAssinadoModel[] = [];


export default function MeusTermosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'termos', userId],
    enabled: !!userId,
    queryFn: () => termosAssinadosRepo.listByClient(userId as string),
  });

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.termos.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<FileSignature />} title={t('cli.termos.emptyTitle')} description={t('cli.termos.emptyDesc')} />
          ) : (
            <div className="space-y-3">
              {items.map((termo) => (
                <button
                  key={termo.id}
                  onClick={() => navigate(`/meu-termo/${termo.id}`)}
                  className="flex w-full items-center gap-4 rounded-[20px] bg-white p-5 text-left transition hover:shadow-elev border border-accent/10 shadow-card"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
                    <FileSignature className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold text-primary">{termo.titulo}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-primary/60">
                      {termo.servicoNome && (
                        <span className="inline-flex items-center gap-1"><Sparkles className="h-3 w-3" />{termo.servicoNome}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />{dateBR(termo.assinadoEm)}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-accent-bright" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
