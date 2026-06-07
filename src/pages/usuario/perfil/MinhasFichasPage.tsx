import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, ClipboardList, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { anamneseRepo } from '@/repositories';
import { BackButton } from '@/components/common/BackButton';
import type { FichaAnamneseModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';

const EMPTY: FichaAnamneseModel[] = [];

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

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
    <div className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto w-full max-w-6xl pb-10">
        <header className="relative flex items-center px-4 py-4 md:px-6 lg:px-8">
          <BackButton />
          <h1 className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl" style={{ color: COLOR_PRIMARY }}>
            {t('cli.fichas.title')}
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center py-20 text-center">
              <ClipboardList className="h-16 w-16" style={{ color: `${COLOR_PRIMARY}33` }} />
              <p className="mt-4 font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>
                {t('cli.fichas.emptyTitle')}
              </p>
              <p className="mt-2 text-sm" style={{ color: `${COLOR_PRIMARY}99` }}>
                {t('cli.fichas.emptyDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((f) => (
                <button
                  key={f.id}
                  onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  className="flex w-full items-center gap-4 rounded-[20px] bg-white p-5 text-left transition hover:shadow-elev"
                  style={{ border: `1px solid ${COLOR_ACCENT}1A`, boxShadow: '0 2px 10px rgba(0,0,0,0.02)' }}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                    <ClipboardList className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
                      {t('apd.formPrefix')}{f.modeloNome ?? f.tipo}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs" style={{ color: COLOR_PRIMARY + '99' }}>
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
                  <ChevronRight className="h-5 w-5 shrink-0" style={{ color: COLOR_ACCENT }} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
