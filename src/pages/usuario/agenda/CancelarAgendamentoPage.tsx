import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Calendar, Check, Clock, Sparkles, CalendarX } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import toast from 'react-hot-toast';
import { appointmentsRepo, clientApptErrorKey } from '@/repositories/appointments';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { COLOR_BG_CARD, COLOR_INK_LIGHT, COLOR_PRIMARY, COLOR_WHITE } from '@/theme/tokens';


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
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('cancelAppt.notFound')}
        description={t('nf.apptDesc')}
        action={<Button onClick={() => navigate('/agenda')}>{t('nf.toAgenda')}</Button>}
      />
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
      // Os admins da clínica são avisados pelo banco (trg_notificar_evento_cliente).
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
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG_CARD }}
    >
      <div className="mx-auto w-full max-w-6xl">
        <div className="gutter pt-6">
          <PageHeader back title={t('cancelAppt.title')} className="mb-0" />
        </div>

        <div className="space-y-8 px-4 py-6 md:px-6 lg:px-8 lg:py-10">
          {/* Warning */}
          <div>
            <h2
              className="font-display text-2xl font-bold leading-tight lg:text-3xl text-primary"
            >
              {t('cancelAppt.confirmQuestion')}
            </h2>
            <p
              className="mt-3 text-sm leading-relaxed md:text-base text-ink-light"
            >
              {t('cancelAppt.confirmDesc')}
            </p>
          </div>

          {/* Compact appointment card */}
          <div
            className="flex items-center gap-4 rounded-[20px] bg-bg-card p-4 border border-accent/5" style={{ boxShadow: `0 5px 15px ${COLOR_PRIMARY}0D` }}
          >
            {appointment.servicoImagem ? (
              <img loading="lazy" decoding="async"
                src={appointment.servicoImagem}
                alt=""
                className="h-[60px] w-[60px] shrink-0 rounded-[12px] object-cover"
              />
            ) : (
              <div
                className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[12px] bg-accent/10"
              >
                <Sparkles className="h-6 w-6 text-accent-bright" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p
                className="text-base font-bold text-primary"
              >
                {appointment.servicoNome ?? t('common.servico')}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  className="inline-flex items-center gap-1 text-xs text-ink-light"
                >
                  <Calendar className="h-3 w-3" />
                  {formatShortDate(dt)}
                </span>
                <span
                  className="inline-flex items-center gap-1 text-xs text-ink-light"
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
              className="text-lg font-bold md:text-xl text-primary"
            >
              {t('cancelAppt.reasonHeading')}
            </p>
            <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {REASONS.map((r) => {
                const isSel = reason === r;
                return (
                  <li key={r}>
                    <button type="button"
                      onClick={() => setReason(r)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-[16px] px-4 py-3 transition'
                      )}
                      style={{
                        backgroundColor: isSel ? COLOR_WHITE : COLOR_BG_CARD,
                        border: `1.5px solid ${isSel ? COLOR_PRIMARY : 'transparent'}`,
                        boxShadow: isSel ? `0 4px 10px ${COLOR_PRIMARY}1A` : 'none',
                      }}
                    >
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full"
                        style={{
                          border: `2px solid ${isSel ? COLOR_PRIMARY : COLOR_INK_LIGHT}`,
                          backgroundColor: isSel ? COLOR_PRIMARY : 'transparent',
                        }}
                      >
                        {isSel && <Check className="h-3 w-3 text-white" />}
                      </span>
                      <span
                        className="text-base"
                        style={{
                          color: isSel ? COLOR_PRIMARY : COLOR_INK_LIGHT,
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
              className="text-lg font-bold md:text-xl text-primary"
            >
              {t('cancelAppt.commentsHeading')}
            </p>
            <textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('cancelAppt.commentsPlaceholder')}
              className="input-field mt-3"
            />
          </div>

          {error && (
            <p className="text-sm font-semibold text-status-error">{error}</p>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button type="button"
              onClick={() => navigate('/sucesso-manter-agendamento')}
              disabled={loading}
              className="inline-flex flex-1 rounded-xl h-11 text-sm font-semibold text-white disabled:opacity-50 items-center justify-center bg-primary"
            >
              {t('cancelAppt.keepBtn')}
            </button>
            <button type="button"
              disabled={!reason || loading}
              onClick={handleCancel}
              className="flex flex-1 items-center justify-center rounded-xl h-11 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 text-primary bg-bg-card border border-primary/10"
            >
              {loading ? (
                <Spinner className="text-primary" size="sm" />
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
