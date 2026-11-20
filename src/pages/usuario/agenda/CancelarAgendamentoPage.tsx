import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Calendar, Check, Clock, Sparkles } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import toast from 'react-hot-toast';
import { appointmentsRepo, clientApptErrorKey } from '@/repositories/appointments';
import { notificationsRepo } from '@/repositories/notifications';
import { cn } from '@/lib/cn';
import { BackButton } from '@/components/common/BackButton';
import { useT, useI18n } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#FBF9F6';

function fmtTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function CancelarAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const REASONS = [t('cancelAppt.reason1'), t('cancelAppt.reason2'), t('cancelAppt.reason3'), t('cancelAppt.reason4')];
  const formatShortDate = (d: Date) =>
    new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(d);
  const appointment = (useLocation().state as any)?.appointment as
    | AppointmentModel
    | undefined;
  const [reason, setReason] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!appointment) {
    return (
      <div className="p-6">
        <p>{t('cancelAppt.notFound')}</p>
        <button
          onClick={() => navigate('/agenda')}
          className="mt-3 text-primary underline"
        >
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const dt = new Date(appointment.dataHora);

  const handleCancel = async () => {
    if (!reason) return;
    setError(null);
    setLoading(true);
    try {
      const { reembolsoPendente } = await appointmentsRepo.cancelarComoCliente(appointment.id);
      if (reembolsoPendente) toast(t('cancelAppt.refundPending'));
      try {
        const fmtFull = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
        if (appointment.clinicaId) {
          await notificationsRepo.notifyClinicAdmins(appointment.clinicaId, {
            titulo: 'Agendamento Cancelado',
            mensagem: `O agendamento de ${appointment.servicoNome} com ${appointment.profissionalNome} no dia ${fmtFull} às ${fmtTime(dt)} foi cancelado.`,
            tipo: 'cancelamento',
          });
        }
      } catch {
        // notifications optional
      }
      navigate('/sucesso-cancelamento');
    } catch (e: any) {
      const key = clientApptErrorKey(e);
      setError(key ? t(key) : t('cancelAppt.cancelError') + (e?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="relative flex items-center px-4 py-3 md:px-6 lg:px-8">
          <BackButton />
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-lg font-bold md:text-xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cancelAppt.title')}
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="space-y-8 px-4 py-6 md:px-6 lg:px-8 lg:py-10">
          {/* Warning */}
          <div>
            <h2
              className="font-display text-[22px] font-bold leading-tight md:text-2xl lg:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cancelAppt.confirmQuestion')}
            </h2>
            <p
              className="mt-3 text-sm leading-relaxed md:text-base"
              style={{ color: 'rgba(0,0,0,0.55)' }}
            >
              {t('cancelAppt.confirmDesc')}
            </p>
          </div>

          {/* Compact appointment card */}
          <div
            className="flex items-center gap-4 rounded-[20px] bg-white p-4"
            style={{
              boxShadow: `0 5px 15px ${COLOR_PRIMARY}0D`,
              border: `1px solid ${COLOR_ACCENT}0D`,
            }}
          >
            {appointment.servicoImagem ? (
              <img
                src={appointment.servicoImagem}
                alt=""
                className="h-[60px] w-[60px] shrink-0 rounded-[12px] object-cover"
              />
            ) : (
              <div
                className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: `${COLOR_ACCENT}1A` }}
              >
                <Sparkles className="h-6 w-6" style={{ color: COLOR_ACCENT }} />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p
                className="text-[16px] font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                {appointment.servicoNome ?? t('common.servico')}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  className="inline-flex items-center gap-1 text-[12px]"
                  style={{ color: 'rgba(0,0,0,0.55)' }}
                >
                  <Calendar className="h-3 w-3" />
                  {formatShortDate(dt)}
                </span>
                <span
                  className="inline-flex items-center gap-1 text-[12px]"
                  style={{ color: 'rgba(0,0,0,0.55)' }}
                >
                  <Clock className="h-3 w-3" />
                  {fmtTime(dt)}
                </span>
              </div>
            </div>
          </div>

          {/* Reason */}
          <div>
            <p
              className="text-[18px] font-bold md:text-xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cancelAppt.reasonHeading')}
            </p>
            <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {REASONS.map((r) => {
                const isSel = reason === r;
                return (
                  <li key={r}>
                    <button
                      onClick={() => setReason(r)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-[16px] px-4 py-3.5 transition'
                      )}
                      style={{
                        backgroundColor: isSel ? '#FFFFFF' : '#F4F4F4',
                        border: `1.5px solid ${isSel ? COLOR_PRIMARY : 'transparent'}`,
                        boxShadow: isSel ? `0 4px 10px ${COLOR_PRIMARY}1A` : 'none',
                      }}
                    >
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full"
                        style={{
                          border: `2px solid ${isSel ? COLOR_PRIMARY : '#9CA3AF'}`,
                          backgroundColor: isSel ? COLOR_PRIMARY : 'transparent',
                        }}
                      >
                        {isSel && <Check className="h-3 w-3 text-white" />}
                      </span>
                      <span
                        className="text-[15px]"
                        style={{
                          color: isSel ? COLOR_PRIMARY : '#4B5563',
                          fontWeight: isSel ? 700 : 500,
                        }}
                      >
                        {r}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Comment */}
          <div>
            <p
              className="text-[18px] font-bold md:text-xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cancelAppt.commentsHeading')}
            </p>
            <textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('cancelAppt.commentsPlaceholder')}
              className="mt-3 w-full rounded-[16px] bg-white p-4 text-sm outline-none transition focus:outline-none"
              style={{
                border: `1px solid ${COLOR_ACCENT}1A`,
              }}
              onFocus={(e) => {
                e.currentTarget.style.border = `1px solid ${COLOR_ACCENT}`;
              }}
              onBlur={(e) => {
                e.currentTarget.style.border = `1px solid ${COLOR_ACCENT}1A`;
              }}
            />
          </div>

          {error && (
            <p className="text-sm font-semibold text-status-error">{error}</p>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              onClick={() => navigate('/sucesso-manter-agendamento')}
              disabled={loading}
              className="flex-1 rounded-[15px] py-4 text-sm font-bold uppercase tracking-[0.5px] text-white disabled:opacity-50"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              {t('cancelAppt.keepBtn')}
            </button>
            <button
              disabled={!reason || loading}
              onClick={handleCancel}
              className="flex flex-1 items-center justify-center rounded-[15px] py-4 text-sm font-bold uppercase tracking-[0.5px] disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                color: COLOR_PRIMARY,
                backgroundColor: 'white',
                border: `1px solid ${COLOR_PRIMARY}1A`,
              }}
            >
              {loading ? (
                <span
                  className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-t-transparent"
                  style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }}
                />
              ) : (
                t('cancelAppt.confirmBtn')
              )}
            </button>
          </div>

          <div className="h-6" />
        </div>
      </div>
    </div>
  );
}
