// Minhas evoluções (item 11.3): o que foi feito em cada atendimento, com o
// produto e o lote. Só leitura, sem os parâmetros do aparelho (o banco nem
// manda). Útil se a cliente tiver uma reação e precisar do lote.
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/stores/auth';
import { evolucoesRepo } from '@/repositories';
import type { EvolucaoDaCliente } from '@/repositories/evolucoes';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { dose } from '@/features/evolucao/evolucao';
import { iconeSistema } from '@/components/icons/IconeSistema';

const MinhaEvolucao = iconeSistema('minha-evolucao');

const VAZIO: EvolucaoDaCliente[] = [];

export default function MinhasEvolucoesPage() {
  const { userId } = useAuth();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { data: itens = VAZIO, isLoading } = useQuery({
    queryKey: ['cliente', 'evolucoes', userId],
    enabled: !!userId,
    queryFn: () => evolucoesRepo.minhas(),
  });
  const data = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
  const validade = (v: string) => v.split('-').reverse().join('/');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.evolucoes.title')} />
        <div className="gutter">
          <div className="py-6">
            {isLoading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-28 w-full rounded-2xl" />
                ))}
              </div>
            ) : itens.length === 0 ? (
              <EmptyState
                icon={<MinhaEvolucao />}
                title={t('appCliente.evolucoes.emptyTitle')}
                description={t('appCliente.evolucoes.emptyDesc')}
              />
            ) : (
              <ul className="space-y-3">
                {itens.map((ev) => (
                  <li key={ev.id} className="rounded-2xl bg-bg-card p-4 shadow-card">
                    <h2 className="font-semibold text-ink">{ev.servicoNome ?? t('comum.atendimento')}</h2>
                    <p className="text-sm text-ink-muted">
                      {[data(ev.dataAtendimento), ev.clinicaNome, ev.profissionalNome].filter(Boolean).join(' · ')}
                    </p>
                    {ev.produtos.length > 0 && (
                      <ul className="mt-3 space-y-1 text-sm text-ink">
                        {ev.produtos.map((p, i) => (
                          <li key={i}>
                            <span className="font-semibold">{p.produto}</span>
                            {[p.lote && `${t('evolucao.lote')} ${p.lote}`, p.validade && `${t('evolucao.validade')} ${validade(p.validade)}`, dose(p)]
                              .filter(Boolean)
                              .map((x) => ` · ${x}`)
                              .join('')}
                          </li>
                        ))}
                      </ul>
                    )}
                    {ev.areas.length > 0 && (
                      <p className="mt-2 text-sm text-ink">
                        <span className="text-ink-muted">{t('evolucao.areas')}: </span>
                        {ev.areas.join(', ')}
                      </p>
                    )}
                    {ev.procedimento && <p className="mt-2 whitespace-pre-line text-sm text-ink">{ev.procedimento}</p>}
                    {ev.orientacoes && (
                      <p className="mt-2 whitespace-pre-line text-sm text-ink">
                        <span className="text-ink-muted">{t('evolucao.orientacoes')}: </span>
                        {ev.orientacoes}
                      </p>
                    )}
                    {ev.intercorrencias && (
                      <p className="mt-2 whitespace-pre-line text-sm text-ink">
                        <span className="text-ink-muted">{t('evolucao.intercorrencias')}: </span>
                        {ev.intercorrencias}
                      </p>
                    )}
                    {ev.adendos.map((a, i) => (
                      <p key={i} className="mt-2 whitespace-pre-line border-l-2 border-accent pl-3 text-sm text-ink">
                        {a.texto}
                        <span className="block text-xs text-ink-muted">
                          {t('evolucao.adendoDe', { data: a.criadoEm ? data(a.criadoEm) : '' })}
                        </span>
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
