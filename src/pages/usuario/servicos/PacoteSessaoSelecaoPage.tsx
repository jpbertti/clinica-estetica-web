import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarCheck, CalendarPlus, CheckCircle2, ChevronRight, Lock, PackageX } from 'lucide-react';
import { packagesRepo } from '@/repositories/packages';
import { appointmentsRepo } from '@/repositories/appointments';
import { useClinicSelection } from '@/stores/clinicSelection';
import type {
  AppointmentModel,
  PacoteContratadoModel,
  PacoteTemplateModel,
  ProfileModel,
} from '@/types/models';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { FlowSteps } from '@/components/common/FlowSteps';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { PASSOS_PACOTE } from '@/hooks/usePassosReserva';
import { cancelarPacoteDaCliente, erroCancelarPacote } from '@/features/atendimentos/cancelarPacote';
import { humanizeError } from '@/lib/errors';
import { horaMin } from '@/utils/format';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Brilho = iconeSistema('brilho');

interface ServicoItem {
  servicoId: string;
  quantidade: number;
  nome?: string;
}

export default function PacoteSessaoSelecaoPage() {
  const navigate = useNavigate();
  const t = useT();
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const state = useLocation().state as {
    pacote?: PacoteTemplateModel;
    profissional?: ProfileModel;
    contratoId?: string;
    doFluxo?: boolean;
    /** Pagou online na contratação: o fluxo teve o passo do pagamento. */
    pagouOnline?: boolean;
  };
  const pacote = state?.pacote;
  const profissional = state?.profissional;
  const contratoId = state?.contratoId;

  const [contrato, setContrato] = useState<PacoteContratadoModel | null>(null);
  const [appointments, setAppointments] = useState<AppointmentModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!contratoId) {
        setLoading(false);
        return;
      }
      try {
        const [c, a] = await Promise.all([
          packagesRepo.getContractById(contratoId),
          appointmentsRepo.listByPackageContract(contratoId),
        ]);
        setContrato(c);
        setAppointments(a);
      } catch (e) {
        setError(humanizeError(e, t('appCliente.sess.loadError')));
      } finally {
        setLoading(false);
      }
    })();
  }, [contratoId, t]);

  if (!pacote || !profissional) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<PackageX />}
        title={t('appCliente.sess.missing')}
        action={<Button onClick={() => navigate('/meus-pacotes')}>{t('comum.voltar')}</Button>}
      />
    );
  }

  const handleConfirmCancel = async () => {
    if (!contrato) return;
    setCancelling(true);
    try {
      await cancelarPacoteDaCliente(t, contrato.id);
      setShowCancelDialog(false);
      navigate(-1);
    } catch (e) {
      setShowCancelDialog(false);
      setError(erroCancelarPacote(t, e));
    } finally {
      setCancelling(false);
    }
  };

  const onSessionTap = (
    service: ServicoItem | null,
    sessaoNumero: number,
    appointment: AppointmentModel | null
  ) => {
    if (appointment && appointment.id) {
      navigate('/detalhes-agendamento', { state: { appointment } });
    } else {
      // Pacote cancelado: bloqueia novos agendamentos.
      if (contrato?.status === 'cancelado') return;
      // A sessão seguinte fica num dia depois da anterior (o banco confere também).
      const anterior = appointments.find(
        (a) =>
          a.sessaoNumero === sessaoNumero - 1 &&
          a.status !== 'cancelado' &&
          (service == null || a.servicoId === service.servicoId),
      );
      const diaSeguinte = anterior ? new Date(anterior.dataHora) : null;
      if (diaSeguinte) diaSeguinte.setDate(diaSeguinte.getDate() + 1);
      const iso = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      navigate(`${prefix}/agendamento`, {
        state: {
          pacote,
          profissional,
          sessaoNumero,
          aPartirDe: diaSeguinte ? iso(diaSeguinte) : undefined,
          sessaoAnteriorEm: anterior?.dataHora,
          serviceId: service?.servicoId,
          serviceName: service?.nome,
          contratoId,
        },
      });
    }
  };

  const canCancelContract =
    contrato &&
    (contrato.sessoesRealizadas ?? 0) === 0 &&
    contrato.status !== 'cancelado';

  // Pacote cancelado → não permite agendar nenhuma sessão (mesmo sem agendamentos).
  const contractCancelled = contrato?.status === 'cancelado';
  // Pacote pago por inteiro: todas as sessões ficam livres para marcar (a ordem
  // das datas continua garantida pelo banco). Sem o pagamento, uma de cada vez.
  const pacotePago = !!contrato?.pago || !!contrato?.pagoOnline;
  const pacoteImg = contrato?.template?.imagemUrl ?? pacote.imagemUrl;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        {/* Passo 2 de 2 só logo depois de contratar; vindo de "Meus pacotes" não é fluxo. */}
        {state?.doFluxo && (
          <FlowSteps<string>
            passos={state.pagouOnline ? ['contratar', 'pagamento', 'sessoes'] : PASSOS_PACOTE}
            atual="sessoes"
          />
        )}
        <PageHeader back fit title={t('appCliente.sess.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Resumo: o pacote e quem atende */}
          <section className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <div className="flex items-center gap-4 px-5 py-4">
              {pacoteImg ? (
                <img
                  loading="eager"
                  decoding="async"
                  src={pacoteImg}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-bright">
                  <Brilho />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold leading-snug text-primary">{pacote.titulo}</p>
                <p className="text-sm text-ink-muted">
                  <span className="num">{pacote.quantidadeSessoes}</span> {t('appCliente.sess.totalSessions')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-t border-divider px-5 py-3">
              <Avatar src={profissional.avatarUrl} name={profissional.nomeCompleto} size={32} />
              <div className="min-w-0 flex-1">
                <p className="eyebrow-sm">{t('comum.profissional')}</p>
                <p className="truncate font-display text-base font-bold text-primary">{profissional.nomeCompleto}</p>
              </div>
            </div>
          </section>

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}

          {loading ? (
            <section>
              <Skeleton className="h-3 w-32 rounded-full" />
              <Skeleton className="mt-3 h-6 w-48 rounded-full" />
              <div className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-4 px-5 py-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-24 rounded-full" />
                      <Skeleton className="h-3 w-40 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <SessionGroups
              pacote={pacote}
              profissional={profissional}
              appointments={appointments}
              contractCancelled={contractCancelled}
              livres={pacotePago}
              onTap={onSessionTap}
            />
          )}

          {/* Cancelar o pacote: só antes da primeira sessão realizada. */}
          {canCancelContract && (
            <button
              type="button"
              onClick={() => setShowCancelDialog(true)}
              className="h-11 w-full rounded-xl text-sm font-semibold text-status-error transition-colors hover:bg-status-error-light"
            >
              {t('appCliente.pkg.cancelTitle')}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!showCancelDialog}
        variant="danger"
        title={t('appCliente.pkg.cancelTitle')}
        message={t('appCliente.sess.cancelDesc')}
        cancelLabel={t('appCliente.pkg.no')}
        confirmLabel={t('appCliente.pkg.cancelTitle')}
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setShowCancelDialog(false)}
      />
    </div>
  );
}

/* ============== Sessões ============== */

function SessionGroups({
  pacote,
  profissional,
  appointments,
  contractCancelled,
  livres,
  onTap,
}: {
  pacote: PacoteTemplateModel;
  profissional: ProfileModel;
  appointments: AppointmentModel[];
  contractCancelled: boolean;
  /** Pacote pago: nenhuma sessão espera a anterior. */
  livres: boolean;
  onTap: (s: ServicoItem | null, n: number, a: AppointmentModel | null) => void;
}) {
  const t = useT();
  const services: (ServicoItem | null)[] =
    pacote.servicos && pacote.servicos.length > 0 ? pacote.servicos : [null];

  return (
    <>
      {services.map((service) => {
        const total = service ? service.quantidade : pacote.quantidadeSessoes;
        return (
          <section key={service?.servicoId ?? 'pacote'}>
            <p className="eyebrow">
              {total} {t('appCliente.pkgd.sessions')}
            </p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">
              {service ? service.nome ?? t('comum.servico') : t('appCliente.sess.packageSessions')}
            </h2>
            <ul className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {Array.from({ length: total }).map((_, idx) => {
                const n = idx + 1;
                const ap = findAppointment(appointments, n, service);
                return (
                  <li key={`${service?.servicoId ?? 'p'}-${n}`}>
                    <SessionRow
                      sessaoNumero={n}
                      appointment={ap}
                      appointments={appointments}
                      service={service}
                      profissional={profissional}
                      contractCancelled={contractCancelled}
                      livre={livres}
                      onTap={() => onTap(service, n, ap)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function findAppointment(
  appointments: AppointmentModel[],
  sessaoNumero: number,
  service: ServicoItem | null
): AppointmentModel | null {
  const found = appointments.find(
    (a) =>
      a.sessaoNumero === sessaoNumero &&
      (service == null || a.servicoId === service.servicoId)
  );
  return found ?? null;
}

function SessionRow({
  sessaoNumero,
  appointment,
  appointments,
  service,
  profissional,
  contractCancelled,
  livre,
  onTap,
}: {
  sessaoNumero: number;
  appointment: AppointmentModel | null;
  appointments: AppointmentModel[];
  service: ServicoItem | null;
  profissional: ProfileModel;
  contractCancelled: boolean;
  livre: boolean;
  onTap: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const isScheduled = !!appointment;
  const isPast =
    isScheduled &&
    (new Date(appointment!.dataHora) < new Date() || appointment!.status === 'concluido');

  // Regra sequencial: a sessão N só abre se N == 1 ou se a N-1 está agendada e não cancelada (mesmo serviço, se houver).
  // Com o pacote pago, todas abrem.
  const canSchedule =
    livre ||
    sessaoNumero === 1 ||
    appointments.some(
      (a) =>
        a.sessaoNumero === sessaoNumero - 1 &&
        a.status !== 'cancelado' &&
        (service == null || a.servicoId === service.servicoId)
    );

  let icone: React.ReactNode;
  let iconeCls: string;
  let subtitulo: React.ReactNode;
  let selo: { texto: string; cls: string } | null = null;
  let bloqueada = false;

  if (isScheduled) {
    const dt = new Date(appointment!.dataHora);
    // "Sex, 27 de nov" (sem os pontos de abreviação do pt-BR).
    const semPonto = (x: string) => x.replace(/\./g, '');
    const dia = semPonto(dt.toLocaleDateString(lang, { weekday: 'short' }));
    const data = `${dia.charAt(0).toUpperCase()}${dia.slice(1)}, ${semPonto(dt.toLocaleDateString(lang, { day: 'numeric', month: 'short' }))}`;
    const hora = horaMin(dt);
    // O profissional do pacote já está no topo da tela: só aparece aqui se for outro.
    const prof = appointment!.profissionalNome;
    const outroProf = prof && prof !== profissional.nomeCompleto;
    subtitulo = (
      <>
        <span className="num">{data}</span> · <span className="num">{hora}</span>
        {outroProf && <> · {prof}</>}
      </>
    );
    selo = statusSelo(appointment!.status, t);
    icone = isPast ? <CheckCircle2 /> : <CalendarCheck />;
    iconeCls = isPast ? 'bg-divider/60 text-ink-muted' : 'bg-accent/10 text-accent-bright';
  } else if (contractCancelled || !canSchedule) {
    icone = <Lock />;
    iconeCls = 'bg-divider/60 text-ink-muted';
    subtitulo = contractCancelled ? t('appCliente.sess.pkgCancelled') : t('appCliente.sess.waitingPrev');
    bloqueada = true;
  } else {
    icone = <CalendarPlus />;
    iconeCls = 'bg-primary/10 text-primary';
    subtitulo = t('appCliente.sess.available');
  }

  const disabled = isPast || bloqueada;

  return (
    <button
      type="button"
      onClick={disabled ? undefined : onTap}
      disabled={disabled}
      className={cn(
        'flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast',
        disabled ? 'cursor-default' : 'hover:bg-bg',
      )}
    >
      <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full [&>svg]:h-5 [&>svg]:w-5', iconeCls)}>
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('font-display text-lg font-bold', bloqueada ? 'text-ink-muted' : 'text-primary')}>
          {t('agendamentoDetalhe.session')} <span className="num">{sessaoNumero}</span>
        </p>
        <p className="text-sm text-ink-muted">{subtitulo}</p>
        {selo && (
          <span className={cn('mt-2 inline-flex rounded-full px-3 py-1 text-xs font-semibold', selo.cls)}>{selo.texto}</span>
        )}
      </div>
      {!disabled && <ChevronRight className="h-5 w-5 shrink-0 text-accent-bright" />}
    </button>
  );
}

/** Selo do status em caixa normal (sem maiúsculas), nas mesmas cores de Meus agendamentos. */
function statusSelo(s: string, t: (k: string) => string): { texto: string; cls: string } {
  switch (s.toLowerCase()) {
    case 'reservado':
      return { texto: t('appCliente.sess.statusReserved'), cls: 'bg-soft-gold text-accent' };
    case 'pendente':
      return { texto: t('appCliente.agenda.waiting'), cls: 'bg-status-warning-light text-status-warning' };
    case 'confirmado':
      return { texto: t('status.confirmado'), cls: 'bg-status-success-light text-status-success' };
    case 'finalizado':
    case 'concluido':
      return { texto: t('agendamentoDetalhe.statusFinished'), cls: 'bg-status-info-light text-status-info' };
    case 'cancelado':
      return { texto: t('status.cancelado'), cls: 'bg-status-error-light text-status-error' };
    case 'falta':
      return { texto: t('appCliente.sess.statusMissed'), cls: 'bg-status-warning-light text-status-warning' };
    default:
      return { texto: s, cls: 'bg-divider/60 text-ink-muted' };
  }
}
