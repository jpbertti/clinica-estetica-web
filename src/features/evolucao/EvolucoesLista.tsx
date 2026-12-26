// Aba "Evoluções" da ficha da cliente (item 11.3). A evolução nasce no
// atendimento (agenda ou aba Agendamentos); aqui ficam as já registradas.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ChevronRight, Lock } from 'lucide-react';
import { evolucoesRepo } from '@/repositories';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { Loading } from '@/components/common/Loading';
import { humanizeError } from '@/lib/errors';
import { dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import { editavel, type Evolucao } from './evolucao';
import { LeituraEvolucao } from './LeituraEvolucao';
import { iconeSistema } from '@/components/icons/IconeSistema';

const MinhaEvolucao = iconeSistema('minha-evolucao');

export function EvolucoesLista({ clinicaId, clienteId, basePath }: { clinicaId: string; clienteId: string; basePath: string }) {
  const t = useT();
  const navigate = useNavigate();
  const [aberta, setAberta] = useState<string | null>(null);
  const q = useQuery({
    ...DE_APOIO,
    queryKey: ['evolucao', 'cliente', clinicaId, clienteId],
    queryFn: () => evolucoesRepo.daCliente(clinicaId, clienteId),
  });

  if (q.isLoading) return <Loading variant="lista" linhas={3} />;
  if (q.isError) return <EmptyState title={humanizeError(q.error, t('evolucao.loadError'))} />;
  const lista = q.data ?? [];
  if (!lista.length) {
    return <EmptyState icon={<MinhaEvolucao />} title={t('evolucao.listaVazia')} description={t('evolucao.listaVaziaDesc')} />;
  }

  return (
    <div className="space-y-3">
      {lista.map((ev) => (
        <div key={ev.id}>
          <button
            type="button"
            onClick={() =>
              ev.agendamentoId ? navigate(`${basePath}/evolucao/${ev.agendamentoId}`) : setAberta(aberta === ev.id ? null : ev.id)
            }
            className="w-full text-left"
          >
            <Card className="flex items-center gap-3 transition-colors hover:bg-bg">
              <MinhaEvolucao className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{ev.servicoNome ?? t('comum.atendimento')}</p>
                <p className="truncate text-sm text-ink-muted">
                  {[dataHoraBR(ev.dataAtendimento), ev.profissionalNome].filter(Boolean).join(' · ')}
                </p>
                {resumoProdutos(ev) && <p className="mt-1 truncate text-sm text-ink">{resumoProdutos(ev)}</p>}
              </div>
              <Situacao ev={ev} />
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
            </Card>
          </button>
          {aberta === ev.id && (
            <div className="mt-2">
              <LeituraEvolucao evolucao={ev} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Situacao({ ev }: { ev: Evolucao }) {
  const t = useT();
  if (editavel(ev.fechaEm)) return <Badge tone="success">{t('evolucao.badgeAberta')}</Badge>;
  return (
    <Badge tone="neutral" className="inline-flex items-center gap-1">
      <Lock className="h-3 w-3" />
      {ev.adendos.length === 0
        ? t('evolucao.badgeFechada')
        : ev.adendos.length === 1
          ? t('evolucao.badgeAdendoUm')
          : t('evolucao.badgeAdendos', { n: ev.adendos.length })}
    </Badge>
  );
}

/** "Toxina 100U (lote C3456A), Anestésico" */
function resumoProdutos(ev: Evolucao): string {
  return ev.produtos.map((p) => (p.lote ? `${p.produto} (${p.lote})` : p.produto)).join(', ');
}
