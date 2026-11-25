import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { evaluationsRepo } from '@/repositories/evaluations';
import type { AppointmentModel, EvaluationModel } from '@/types/models';
import { useT, useI18n } from '@/i18n';
import { Loading } from '@/components/common/Loading';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { COLOR_ACCENT } from '@/theme/tokens';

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
    if (!iso) return t('cli.aval.unknownDate');
    const d = new Date(iso);
    return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  };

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
    <div
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.aval.title')} className="mb-0" />
        </div>

        <div className="py-6 px-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<Star />} title={t('cli.aval.empty')} />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {items.map((av) => (
                <EvaluationCard
                  key={av.id}
                  avaliacao={av}
                  editavel={podeEditar(av.criadoEm)}
                  formatDate={formatDate}
                  onEdit={() => editar(av)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EvaluationCard({
  avaliacao,
  editavel,
  formatDate,
  onEdit,
}: {
  avaliacao: EvaluationModel;
  editavel: boolean;
  formatDate: (iso?: string | null) => string;
  onEdit: () => void;
}) {
  const t = useT();
  return (
    <div
      className="rounded-[20px] bg-bg-card p-5 border border-accent/10 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p
            className="text-lg font-bold leading-tight text-ink"
          >
            {avaliacao.serviceName ?? t('common.procedimento')}
          </p>
          <p
            className="mt-1 text-xs font-semibold text-primary/60"
          >
            {t('cli.aval.ratedOnPrefix')}{formatDate(avaliacao.criadoEm)}
          </p>
        </div>
        <div className="flex shrink-0">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className="h-4 w-4"
              style={{
                color: i < avaliacao.nota ? COLOR_ACCENT : `${COLOR_ACCENT}33`,
                fill: i < avaliacao.nota ? COLOR_ACCENT : 'transparent',
              }}
            />
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-start gap-3">
        {avaliacao.fotos && avaliacao.fotos.length > 0 && (
          <img loading="lazy" decoding="async"
            src={avaliacao.fotos[0]}
            alt=""
            className="h-20 w-20 shrink-0 rounded-[12px] object-cover border border-accent/20"
          />
        )}
        <p
          className="flex-1 text-sm italic leading-relaxed text-ink/80"
        >
          {avaliacao.comentario ?? t('cli.aval.noComment')}
        </p>
      </div>

      <div
        className="mt-4 flex items-center justify-between border-t pt-3 border-accent/10"
      >
        <div className="flex items-center gap-2">
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/5"
          >
            <User className="h-3.5 w-3.5 text-primary" />
          </div>
          <p className="text-xs text-primary">
            {t('common.profissional')}:{' '}
            <span className="font-bold">{avaliacao.professionalName ?? t('common.profissional')}</span>
          </p>
        </div>
        {editavel && (
          <button type="button"
            onClick={onEdit}
            className="link-action text-xs"
          >
            {t('ana.edit')}
          </button>
        )}
      </div>
    </div>
  );
}
