import { useQuery } from '@tanstack/react-query';
import { Coins, Gift, Sparkles } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import type { FidelidadeRecompensaModel } from '@/types/models';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioFidelidade = iconeSistema('vazio-fidelidade');


export default function ClienteFidelidadePage() {
  const { userId } = useAuth();
  const t = useT();
  const lang = useI18n((s) => s.lang);

  const { data, isLoading } = useQuery({
    queryKey: ['cliente', 'fidelidade', userId],
    enabled: !!userId,
    queryFn: async () => {
      const uid = userId as string;
      // Saldos e extrato em paralelo; recompensas de todas as clínicas numa consulta só.
      const [saldos, trans] = await Promise.all([
        fidelidadeRepo.listClienteSaldos(uid),
        fidelidadeRepo.listTransacoesCliente(uid),
      ]);
      const rewardsByClinica = await fidelidadeRepo.listActiveRewardsByClinicas(saldos.map((s) => s.clinicaId));
      return { saldos, rewardsByClinica, trans };
    },
  });

  const benefitLabel = (r: FidelidadeRecompensaModel) => {
    switch (r.tipo) {
      case 'desconto_percentual':
        return `${r.valor ?? 0}% ${t('fidelidade.type.desconto_percentual').toLowerCase()}`;
      case 'credito_reais':
        return `${moeda(r.valor ?? 0)} ${t('appCliente.fid.credit').toLowerCase()}`;
      case 'servico_gratis':
        return t('fidelidade.type.servico_gratis');
      case 'produto_gratis':
        return t('fidelidade.type.produto_gratis');
      default:
        return t('fidelidade.type.brinde');
    }
  };

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <TopoFolhas titulo={t('appCliente.fid.title')} />

        <div className="gutter pt-6">
          {isLoading ? (
            <Loading />
          ) : !data || (data.saldos.length === 0 && data.trans.length === 0) ? (
            <EmptyState icon={<VazioFidelidade />} title={t('appCliente.fid.empty')} description={t('appCliente.fid.emptyHint')} />
          ) : (
            <div className="space-y-6">
              {/* Saldo por clínica + catálogo */}
              {data.saldos.map((s) => {
                const rewards = data.rewardsByClinica[s.clinicaId] ?? [];
                return (
                  <Card key={s.clinicaId}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-ink-muted">{s.clinicaNome}</p>
                        <p className="mt-1 font-display text-3xl font-bold text-primary">
                          {s.saldo} <span className="text-base font-semibold text-ink-muted">{t('appCliente.fid.points')}</span>
                        </p>
                      </div>
                      <span className="rounded-2xl bg-soft-gold p-3 text-accent">
                        <Coins className="h-6 w-6" />
                      </span>
                    </div>

                    {rewards.length > 0 && (
                      <div className="mt-4 border-t border-divider pt-4">
                        <p className="eyebrow mb-2">
                          <Gift className="h-3.5 w-3.5" /> {t('appCliente.fid.catalog')}
                        </p>
                        <ul className="space-y-2">
                          {rewards.map((r) => {
                            const ok = s.saldo >= r.pontosCusto;
                            return (
                              <li
                                key={r.id}
                                className={cn(
                                  'flex items-center justify-between gap-3 rounded-xl border border-divider p-3',
                                  ok ? 'bg-bg-card' : 'opacity-60'
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-primary">{r.titulo}</p>
                                  <p className="truncate text-xs text-ink-muted">{benefitLabel(r)}</p>
                                </div>
                                <span
                                  className={cn(
                                    'shrink-0 rounded-full px-3 py-1 text-xs font-bold',
                                    ok ? 'bg-soft-green text-primary' : 'bg-bg text-ink-muted'
                                  )}
                                >
                                  {r.pontosCusto} {t('appCliente.fid.pts')}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                        <p className="mt-3 inline-flex items-center gap-1 text-xs text-ink-muted">
                          <Sparkles className="h-3 w-3 text-accent" /> {t('appCliente.fid.redeemHint')}
                        </p>
                      </div>
                    )}
                  </Card>
                );
              })}

              {/* Extrato */}
              {data.trans.length > 0 && (
                <div>
                  <h2 className="mb-2 font-display text-lg font-bold text-primary">{t('appCliente.fid.history')}</h2>
                  <Card className="!p-0">
                    <ul className="divide-y divide-divider">
                      {data.trans.map((tr) => (
                        <li key={tr.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{tr.descricao ?? t(`fidelidade.origem.${tr.origem}`)}</p>
                            <p className="text-xs text-ink-muted">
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
