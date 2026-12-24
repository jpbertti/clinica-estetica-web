// Meus orçamentos (item 11.2): os orçamentos que as clínicas enviaram para a
// cliente logada, de todas as clínicas. Tocar abre o orçamento pelo link, onde
// ela aprova ou recusa.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { orcamentosRepo, type MeuOrcamento } from '@/repositories/orcamentos';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Spinner';
import { TOM_STATUS, podeResponder } from '@/features/orcamentos/orcamentos';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Orcamentos = iconeSistema('orcamentos');

const VAZIO: MeuOrcamento[] = [];

export default function MeusOrcamentosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { data: itens = VAZIO, isLoading } = useQuery({
    queryKey: ['cliente', 'orcamentos', userId],
    enabled: !!userId,
    queryFn: () => orcamentosRepo.meus(),
  });

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('orcamento.meusTitulo')} />
        <div className="gutter">
          <div className="py-6">
            {isLoading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-2xl" />
                ))}
              </div>
            ) : itens.length === 0 ? (
              <EmptyState icon={<Orcamentos />} title={t('orcamento.meusVazio')} description={t('orcamento.meusVazioTexto')} />
            ) : (
              <ul className="space-y-3">
                {itens.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/orcamento/${o.token}`)}
                      className="press flex w-full items-center gap-3 rounded-2xl bg-bg-card p-4 text-left shadow-card"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">{o.clinicaNome}</span>
                          <Badge tone={TOM_STATUS[o.status]}>{t(`orcamento.status.${o.status}`)}</Badge>
                        </span>
                        <span className="num mt-1 block text-sm text-ink-muted">
                          {moeda(o.total)}
                          {podeResponder(o.status) && ` · ${t('orcamento.publicoValidoAte', { data: dataBR(o.validade, lang) })}`}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                    </button>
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
