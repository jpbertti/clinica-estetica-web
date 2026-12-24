import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { evaluationsRepo } from '@/repositories/evaluations';
import type { AppointmentModel, EvaluationModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { dataCurta } from '@/utils/format';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioAvaliacoes = iconeSistema('vazio-avaliacoes');

const EMPTY: EvaluationModel[] = [];

export default function HistoricoAvaliacoesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { userId } = useAuth();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'avaliacoes', userId],
    enabled: !!userId,
    queryFn: () => evaluationsRepo.listByClient(userId as string),
  });

  const formatDate = (iso?: string | null) => {
    if (!iso) return t('appCliente.aval.unknownDate');
    return dataCurta(iso, lang);
  };

  // A avaliação pode ser editada por 7 dias.
  const podeEditar = (iso?: string | null) => {
    if (!iso) return false;
    const diff = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
    return diff <= 7;
  };

  const editar = (av: EvaluationModel) => {
    const appointment: AppointmentModel = {
      id: av.agendamentoId,
      clienteId: av.clienteId,
      profissionalId: av.profissionalId,
      servicoId: '',
      dataHora: av.appointmentDate ?? new Date().toISOString(),
      status: 'concluido',
      criadoEm: new Date().toISOString(),
      servicoNome: av.serviceName,
      profissionalNome: av.professionalName,
    };
    navigate(`/avaliar-atendimento?id=${av.agendamentoId}`, {
      state: { appointment, initialEvaluation: av },
    });
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.aval.title')} />
        <div className="gutter">

        <div className="py-6">
          {loading ? (
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {[0, 1].map((i) => (
                <div key={i} className="space-y-2 px-5 py-4">
                  <Skeleton className="h-4 w-48 rounded-full" />
                  <Skeleton className="h-3 w-32 rounded-full" />
                  <Skeleton className="h-3 w-full rounded-full" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState icon={<VazioAvaliacoes />} title={t('appCliente.aval.empty')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {items.map((av) => (
                <li key={av.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg font-bold text-primary">
                        {av.serviceName ?? t('comum.procedimento')}
                      </p>
                      <p className="text-sm text-ink-muted">
                        {t('appCliente.aval.ratedOnPrefix')}
                        <span className="num">{formatDate(av.criadoEm)}</span>
                      </p>
                      {av.professionalName && <p className="text-sm text-ink-muted">{av.professionalName}</p>}
                    </div>
                    <Estrelas nota={av.nota} />
                  </div>

                  {(av.comentario || (av.fotos && av.fotos.length > 0)) && (
                    <div className="mt-3 flex items-start gap-3">
                      {av.fotos && av.fotos.length > 0 && (
                        <img
                          loading="lazy"
                          decoding="async"
                          src={av.fotos[0]}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      {av.comentario && <p className="flex-1 text-sm leading-relaxed text-ink">{av.comentario}</p>}
                    </div>
                  )}

                  {podeEditar(av.criadoEm) && (
                    <button type="button" onClick={() => editar(av)} className="link-action mt-3 text-sm">
                      {t('anamnese.edit')}
                    </button>
                  )}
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

function Estrelas({ nota }: { nota: number }) {
  return (
    <span className="flex shrink-0 gap-0.5" role="img" aria-label={`${nota}/5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star
          key={i}
          aria-hidden
          className={cn('h-4 w-4', i < nota ? 'fill-current text-accent-bright' : 'text-divider')}
        />
      ))}
    </span>
  );
}
