// Aba "Orientações" da ficha da cliente (14.4): o que ela recebeu desta
// clínica. O toque abre a página do atendimento, com o texto e o reenvio.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCheck, HeartPulse } from 'lucide-react';
import { orientacoesRepo } from '@/repositories/orientacoes';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/Spinner';
import { useT, useI18n } from '@/i18n';
import type { OrientacaoEnviada } from './orientacoes';
import { iconeSistema } from '@/components/icons/IconeSistema';

const OrientacaoPosAtendimento = iconeSistema('orientacao-pos-atendimento');

const VAZIO: OrientacaoEnviada[] = [];

/** O ícone das orientações (aba da ficha). */
export const IconeOrientacoes = HeartPulse;

export function OrientacoesCliente({ clinicaId, clienteId, base }: { clinicaId: string; clienteId: string; base: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const { data: itens = VAZIO, isLoading } = useQuery({
    queryKey: ['orientacoes', 'cliente', clinicaId, clienteId],
    queryFn: () => orientacoesRepo.daCliente(clinicaId, clienteId),
  });
  const dia = (iso: string) => new Date(iso).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' });

  if (isLoading) return <Skeleton className="h-24 w-full rounded-2xl" />;
  if (itens.length === 0) {
    return <EmptyState icon={<OrientacaoPosAtendimento />} title={t('orientacoes.fichaVazioTitulo')} description={t('orientacoes.fichaVazioDesc')} />;
  }

  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {itens.map((o) => {
        const corpo = (
          <>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
              <OrientacaoPosAtendimento />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{o.titulo}</span>
              <span className="block truncate text-sm text-ink-muted">
                {[o.servicoNome, dia(o.dataAtendimento ?? o.criadoEm), o.profissionalNome].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-sm text-ink-muted">
              {o.lidaEm && <CheckCheck className="h-4 w-4 text-primary" aria-hidden />}
              {o.lidaEm ? t('orientacoes.lida') : t('orientacoes.naoLida')}
            </span>
          </>
        );
        return (
          <li key={o.id}>
            {o.agendamentoId ? (
              <button
                type="button"
                onClick={() => navigate(`${base}/clientes/${clienteId}/orientacoes/${o.agendamentoId}`)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none"
              >
                {corpo}
              </button>
            ) : (
              <div className="flex items-center gap-3 px-4 py-3">{corpo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
