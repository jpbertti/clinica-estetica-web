import { useQuery } from '@tanstack/react-query';
import { Coins, Gift, Sparkles } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import type { FidelidadeRecompensaModel } from '@/types/models';
import { BackButton } from '@/components/common/BackButton';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';

const COLOR_BG = '#F6F4EF';

export default function ClienteFidelidadePage() {
  const { userId } = useAuth();
  const t = useT();
  const lang = useI18n((s) => s.lang);

  const { data, isLoading } = useQuery({
    queryKey: ['cliente', 'fidelidade', userId],
    enabled: !!userId,
    queryFn: async () => {
      const uid = userId as string;
      const saldos = await fidelidadeRepo.listClienteSaldos(uid);
      const rewardsByClinica: Record<string, FidelidadeRecompensaModel[]> = {};
      await Promise.all(
        saldos.map(async (s) => {
          rewardsByClinica[s.clinicaId] = await fidelidadeRepo.listActiveRewards(s.clinicaId);
        })
      );
      const trans = await fidelidadeRepo.listTransacoesCliente(uid);
      return { saldos, rewardsByClinica, trans };
    },
  });

  const benefitLabel = (r: FidelidadeRecompensaModel) => {
    switch (r.tipo) {
      case 'desconto_percentual':
        return `${r.valor ?? 0}% ${t('fid.type.desconto_percentual').toLowerCase()}`;
      case 'credito_reais':
        return `${currency(r.valor ?? 0)} ${t('cli.fid.credit').toLowerCase()}`;
      case 'servico_gratis':
        return t('fid.type.servico_gratis');
      case 'produto_gratis':
        return t('fid.type.produto_gratis');
      default:
        return t('fid.type.brinde');
    }
  };

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto w-full max-w-3xl pb-10">
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <BackButton />
          <h1 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cli.fid.title')}</h1>
        </header>

        <div className="px-4 md:px-6 lg:px-8">
          {isLoading ? (
            <Loading />
          ) : !data || (data.saldos.length === 0 && data.trans.length === 0) ? (
            <EmptyState icon={<Coins className="h-10 w-10" />} title={t('cli.fid.empty')} description={t('cli.fid.emptyHint')} />
          ) : (
            <div className="space-y-6">
              {/* Saldo por clínica + catálogo */}
              {data.saldos.map((s) => {
                const rewards = data.rewardsByClinica[s.clinicaId] ?? [];
                return (
                  <Card key={s.clinicaId}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">{s.clinicaNome}</p>
                        <p className="mt-1 font-display text-3xl font-bold text-primary">
                          {s.saldo} <span className="text-base font-semibold text-ink-muted">{t('cli.fid.points')}</span>
                        </p>
                      </div>
                      <span className="rounded-2xl bg-soft-gold p-3 text-accent">
                        <Coins className="h-6 w-6" />
                      </span>
                    </div>

                    {rewards.length > 0 && (
                      <div className="mt-4 border-t border-divider pt-4">
                        <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-accent">
                          <Gift className="h-3.5 w-3.5" /> {t('cli.fid.catalog')}
                        </p>
                        <ul className="space-y-2">
                          {rewards.map((r) => {
                            const ok = s.saldo >= r.pontosCusto;
                            return (
                              <li
                                key={r.id}
                                className={cn(
                                  'flex items-center justify-between gap-3 rounded-xl border border-divider p-3',
                                  ok ? 'bg-white' : 'opacity-60'
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-primary">{r.titulo}</p>
                                  <p className="truncate text-xs text-ink-muted">{benefitLabel(r)}</p>
                                </div>
                                <span
                                  className={cn(
                                    'shrink-0 rounded-full px-2.5 py-1 text-xs font-bold',
                                    ok ? 'bg-soft-green text-primary' : 'bg-bg text-ink-muted'
                                  )}
                                >
                                  {r.pontosCusto} {t('cli.fid.pts')}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                        <p className="mt-3 inline-flex items-center gap-1 text-[11px] text-ink-muted">
                          <Sparkles className="h-3 w-3 text-accent" /> {t('cli.fid.redeemHint')}
                        </p>
                      </div>
                    )}
                  </Card>
                );
              })}

              {/* Extrato */}
              {data.trans.length > 0 && (
                <div>
                  <h2 className="mb-2 font-display text-lg font-bold text-primary">{t('cli.fid.history')}</h2>
                  <Card className="!p-0">
                    <ul className="divide-y divide-divider">
                      {data.trans.map((tr) => (
                        <li key={tr.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{tr.descricao ?? t(`fid.origem.${tr.origem}`)}</p>
                            <p className="text-[11px] text-ink-muted">
                              {new Date(tr.criadoEm).toLocaleDateString(lang, { day: '2-digit', month: 'short', year: 'numeric' })}
                            </p>
                          </div>
                          <span className={cn('shrink-0 text-sm font-bold', tr.pontos >= 0 ? 'text-status-success' : 'text-status-error')}>
                            {tr.pontos >= 0 ? '+' : ''}{tr.pontos}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
