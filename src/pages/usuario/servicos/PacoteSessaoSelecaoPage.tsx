import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  LockKeyhole,
  Package,
  X,
} from 'lucide-react';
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
import { BackButton } from '@/components/common/BackButton';
import { useT, useI18n } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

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
      } catch (e: any) {
        setError(t('cli.sess.loadError') + (e?.message ?? ''));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contratoId]);

  if (!pacote || !profissional) {
    return (
      <div className="p-6">
        <p>{t('cli.sess.missing')}</p>
        <button
          onClick={() => navigate('/meus-pacotes')}
          className="mt-3 text-primary underline"
        >
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const handleConfirmCancel = async () => {
    if (!contrato) return;
    setCancelling(true);
    try {
      await packagesRepo.cancelContract(contrato.id);
      setShowCancelDialog(false);
      navigate(-1);
    } catch (e: any) {
      setError(t('cli.sess.cancelError') + (e?.message ?? ''));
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
      navigate(`${prefix}/agendamento`, {
        state: {
          pacote,
          profissional,
          sessaoNumero,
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
  const pacoteImg = contrato?.template?.imagemUrl ?? pacote.imagemUrl;

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="relative flex items-center px-4 py-4 md:px-6 lg:px-8">
          <BackButton />
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold leading-tight md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.sess.title')}
          </h1>
          {canCancelContract && (
            <button
              onClick={() => setShowCancelDialog(true)}
              className="ml-auto text-[13px] font-bold"
              style={{ color: '#EF6868' }}
            >
              {t('common.cancelar')}
            </button>
          )}
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        {error && (
          <p className="mx-4 mb-2 text-sm font-semibold text-status-error md:mx-6 lg:mx-8">
            {error}
          </p>
        )}

        {loading ? (
          <div className="flex justify-center py-20">
            <div
              className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
              style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }}
            />
          </div>
        ) : (
          <div className="px-4 pb-10 md:px-6 lg:px-8">
            <div
              className="overflow-hidden rounded-[30px] bg-white"
              style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}
            >
              <div className="p-5 md:p-8">
                {/* Header info do pacote */}
                <div className="flex items-center gap-4">
                  {pacoteImg ? (
                    <img
                      src={pacoteImg}
                      alt={pacote.titulo}
                      className="h-12 w-12 shrink-0 rounded-[15px] object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[15px]"
                      style={{ backgroundColor: `${COLOR_PRIMARY}14` }}
                    >
                      <Package className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p
                      className="font-display text-[18px] font-bold"
                      style={{ color: COLOR_PRIMARY }}
                    >
                      {pacote.titulo}
                    </p>
                    <p className="text-[12px] font-medium text-black/40">
                      {pacote.quantidadeSessoes} {t('cli.sess.totalSessions')}
                    </p>
                  </div>
                </div>

                {/* Divider */}
                <div className="my-6 border-t border-[#F0F0F0]" />

                {/* Sessions */}
                <SessionGroups
                  pacote={pacote}
                  profissional={profissional}
                  appointments={appointments}
                  contractCancelled={contractCancelled}
                  onTap={onSessionTap}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cancel dialog */}
      {showCancelDialog && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !cancelling && setShowCancelDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-[20px] bg-white p-6 shadow-elev"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              className="font-display text-xl font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.pkg.cancelTitle')}
            </h2>
            <p className="mt-2 text-sm text-ink/70">
              {t('cli.sess.cancelDesc')}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowCancelDialog(false)}
                disabled={cancelling}
                className="px-4 py-2 text-sm font-bold"
                style={{ color: COLOR_ACCENT }}
              >
                {t('cli.pkg.no')}
              </button>
              <button
                onClick={handleConfirmCancel}
                disabled={cancelling}
                className="px-4 py-2 text-sm font-bold text-red-500 disabled:opacity-60"
              >
                {cancelling ? t('cli.pkg.cancelling') : t('cancelAppt.confirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============== Sessions builder ============== */

function SessionGroups({
  pacote,
  profissional,
  appointments,
  contractCancelled,
  onTap,
}: {
  pacote: PacoteTemplateModel;
  profissional: ProfileModel;
  appointments: AppointmentModel[];
  contractCancelled: boolean;
  onTap: (s: ServicoItem | null, n: number, a: AppointmentModel | null) => void;
}) {
  const t = useT();
  const services = pacote.servicos;

  if (!services || services.length === 0) {
    return (
      <div>
        <SectionHeader title={t('cli.sess.packageSessions')} />
        <div className="mt-3 space-y-3">
          {Array.from({ length: pacote.quantidadeSessoes }).map((_, idx) => {
            const n = idx + 1;
            const ap = findAppointment(appointments, n, null);
            return (
              <SessionCard
                key={n}
                sessaoNumero={n}
                appointment={ap}
                appointments={appointments}
                service={null}
                profissional={profissional}
                contractCancelled={contractCancelled}
                onTap={() => onTap(null, n, ap)}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {services.map((service) => (
        <div key={service.servicoId}>
          <SectionHeader title={service.nome ?? t('common.servico')} />
          <div className="mt-3 space-y-3">
            {Array.from({ length: service.quantidade }).map((_, idx) => {
              const n = idx + 1;
              const ap = findAppointment(appointments, n, service);
              return (
                <SessionCard
                  key={`${service.servicoId}-${n}`}
                  sessaoNumero={n}
                  appointment={ap}
                  appointments={appointments}
                  service={service}
                  profissional={profissional}
                  contractCancelled={contractCancelled}
                  onTap={() => onTap(service, n, ap)}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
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

function SectionHeader({ title }: { title: string }) {
  return (
    <h3
      className="text-[19px] font-extrabold"
      style={{ color: COLOR_PRIMARY, letterSpacing: '0.5px' }}
    >
      {title}
    </h3>
  );
}

function SessionCard({
  sessaoNumero,
  appointment,
  appointments,
  service,
  profissional,
  contractCancelled,
  onTap,
}: {
  sessaoNumero: number;
  appointment: AppointmentModel | null;
  appointments: AppointmentModel[];
  service: ServicoItem | null;
  profissional: ProfileModel;
  contractCancelled: boolean;
  onTap: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const isScheduled = !!appointment;
  const isPast =
    isScheduled &&
    (new Date(appointment!.dataHora) < new Date() || appointment!.status === 'concluido');

  // Sequential rule: sessão N só está disponível se N==1 OU sessão N-1 está agendada e NÃO cancelada (mesmo serviço se houver)
  const canSchedule =
    sessaoNumero === 1 ||
    appointments.some(
      (a) =>
        a.sessaoNumero === sessaoNumero - 1 &&
        a.status !== 'cancelado' &&
        (service == null || a.servicoId === service.servicoId)
    );

  let icon: React.ReactNode;
  let iconColor = COLOR_PRIMARY;
  let iconBg = `${COLOR_PRIMARY}14`;
  let titleColor = COLOR_PRIMARY;
  let isLocked = false;
  let subtitle: React.ReactNode = '';

  if (isScheduled) {
    const dt = new Date(appointment!.dataHora);
    const dateStr = dt.toLocaleDateString(lang);
    const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const profName = appointment!.profissionalNome ?? profissional.nomeCompleto;
    const statusText = translateStatus(appointment!.status, t);
    const statusColor = getStatusColor(appointment!.status);

    icon = isPast ? <LockKeyhole className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />;
    iconColor = isPast ? '#9CA3AF' : COLOR_ACCENT;
    iconBg = isPast ? '#0000001F' : `${COLOR_ACCENT}1A`;
    titleColor = isPast ? '#9CA3AF' : COLOR_ACCENT;

    subtitle = (
      <>
        {t('cfm.dateLabel')}: {dateStr} {t('apd.to')} {timeStr}
        <br />
        {t('common.profissional')}: {profName}
        <br />
        {t('cli.sess.statusWord')}:{' '}
        <span style={{ color: statusColor, fontWeight: 700 }}>{statusText}</span>
      </>
    );
  } else if (contractCancelled) {
    icon = <Lock className="h-5 w-5" />;
    iconColor = '#9CA3AF';
    iconBg = '#0000000A';
    titleColor = '#9CA3AF';
    isLocked = true;
    subtitle = t('cli.sess.pkgCancelled');
  } else if (!canSchedule) {
    icon = <Lock className="h-5 w-5" />;
    iconColor = '#9CA3AF';
    iconBg = '#0000000A';
    titleColor = '#9CA3AF';
    isLocked = true;
    subtitle = t('cli.sess.waitingPrev');
  } else {
    icon = <CalendarRange className="h-5 w-5" />;
    iconColor = `${COLOR_PRIMARY}80`;
    iconBg = `${COLOR_PRIMARY}1A`;
    titleColor = COLOR_PRIMARY;
    subtitle = t('cli.sess.available');
  }

  const disabled = isPast || isLocked;

  return (
    <button
      onClick={disabled ? undefined : onTap}
      disabled={disabled}
      className={cn(
        'flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition',
        !disabled && 'hover:bg-black/[0.015]'
      )}
      style={{
        backgroundColor: '#F9F9F9',
        border: `1.5px solid ${
          isScheduled && !isPast ? `${COLOR_ACCENT}66` : 'transparent'
        }`,
      }}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
        style={{ backgroundColor: iconBg, color: iconColor }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="text-[14px] font-bold"
          style={{ color: titleColor }}
        >
          {t('apd.session')} {sessaoNumero}
        </p>
        <p
          className="mt-1 text-[12px] leading-relaxed"
          style={{ color: disabled ? '#00000033' : '#00000073' }}
        >
          {subtitle}
        </p>
      </div>
      {disabled ? (
        <Lock className="h-4 w-4 shrink-0 text-black/15" />
      ) : (
        <ChevronRight
          className="h-5 w-5 shrink-0"
          style={{ color: isScheduled ? COLOR_ACCENT : '#0000001F' }}
        />
      )}
    </button>
  );
}

function translateStatus(s: string, t: (k: string) => string): string {
  switch (s.toLowerCase()) {
    case 'reservado': return t('cli.sess.statusReserved').toUpperCase();
    case 'confirmado': return t('status.confirmado').toUpperCase();
    case 'finalizado':
    case 'concluido': return t('apd.statusFinished').toUpperCase();
    case 'cancelado': return t('status.cancelado').toUpperCase();
    case 'falta': return t('cli.sess.statusMissed').toUpperCase();
    case 'pendente': return t('status.pendente').toUpperCase();
    default: return s.toUpperCase();
  }
}

function getStatusColor(s: string): string {
  switch (s.toLowerCase()) {
    case 'reservado':
    case 'pendente': return COLOR_ACCENT;
    case 'confirmado': return '#2563EB';
    case 'finalizado':
    case 'concluido': return '#16A34A';
    case 'cancelado': return '#DC2626';
    case 'falta': return '#EA580C';
    default: return '#00000073';
  }
}
