import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, ClipboardList, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { anamneseRepo } from '@/repositories';
import type { FichaAnamneseModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';

const EMPTY: FichaAnamneseModel[] = [];


export default function MinhasFichasPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'fichas', userId],
    enabled: !!userId,
    queryFn: () => anamneseRepo.listByClient(userId as string),
  });

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.fichas.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<ClipboardList />} title={t('cli.fichas.emptyTitle')} description={t('cli.fichas.emptyDesc')} />
          ) : (
            <div className="space-y-3">
              {items.map((f) => (
                <button type="button"
                  key={f.id}
                  onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  className="flex w-full items-center gap-4 rounded-[20px] bg-bg-card p-5 text-left transition hover:shadow-elev border border-accent/10 shadow-card"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
                    <ClipboardList className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold text-primary">
                      {t('apd.formPrefix')}{f.modeloNome ?? f.tipo}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-primary/60">
                      {f.servicoNome && (
                        <span className="inline-flex items-center gap-1"><Sparkles className="h-3 w-3" />{f.servicoNome}</span>
                      )}
                      {f.profissionalNome && (
                        <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" />{f.profissionalNome}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />{dateBR(f.dataHora ?? f.criadoEm)}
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
