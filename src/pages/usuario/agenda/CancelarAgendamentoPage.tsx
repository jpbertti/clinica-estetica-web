import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, CalendarX } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import toast from 'react-hot-toast';
import { appointmentsRepo, clientApptErrorKey } from '@/repositories/appointments';
import { cn } from '@/lib/cn';
import { capitalize } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { humanizeError } from '@/lib/errors';

function fmtTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function CancelarAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const REASONS = [t('cancelAppt.reason1'), t('cancelAppt.reason2'), t('cancelAppt.reason3'), t('cancelAppt.reason4')];
  const appointment = (useLocation().state as any)?.appointment as AppointmentModel | undefined;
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
  const quando = capitalize(
    new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(dt).replace(/\./g, ''),
  );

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
      setError(key ? t(key) : humanizeError(e, t('cancelAppt.cancelError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-3xl flex-1 pt-6">
        <PageHeader back title={t('cancelAppt.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* O que vai ser cancelado */}
          <section>
            <p className="eyebrow">{t('cancelAppt.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cancelAppt.confirmQuestion')}</h2>
            <p className="mt-2 text-sm text-ink-muted">{t('cancelAppt.confirmDesc')}</p>

            <div className="mt-4 flex items-center gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
              {appointment.servicoImagem ? (
                <img
                  loading="lazy"
                  decoding="async"
                  src={appointment.servicoImagem}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-accent/10">
                  <Sparkles className="h-6 w-6 text-accent-bright" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold text-primary">{appointment.servicoNome ?? t('common.servico')}</p>
                <p className="text-sm text-ink-muted">
                  <span className="num">
                    {quando} · {fmtTime(dt)}
                  </span>
                  {appointment.profissionalNome ? ` · ${appointment.profissionalNome}` : ''}
                </p>
              </div>
            </div>
          </section>

          {/* Motivo */}
          <section>
            <p className="eyebrow">{t('cancelAppt.reasonEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cancelAppt.reasonHeading')}</h2>
            <ul
              role="radiogroup"
              aria-label={t('cancelAppt.reasonHeading')}
              className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card"
            >
              {REASONS.map((r) => {
                const sel = reason === r;
                return (
                  <li key={r}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      onClick={() => setReason(r)}
                      className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-bg"
                    >
                      <span
                        className={cn(
                          'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-fast',
                          sel ? 'border-primary' : 'border-ink-muted/50',
                        )}
                        aria-hidden
                      >
                        {sel && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                      </span>
                      <span className={cn('text-base', sel ? 'font-semibold text-primary' : 'text-ink')}>{r}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <Textarea
            label={t('cancelAppt.commentsHeading')}
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('cancelAppt.commentsPlaceholder')}
          />

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
        </div>
      </div>

      <StickyActionBar stack>
        {/* Mesma largura da coluna do conteúdo. */}
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 md:px-6 lg:px-8">
          {!reason && <p className="text-center text-sm text-ink-muted">{t('cancelAppt.pickReason')}</p>}
          <Button variant="danger" size="lg" className="w-full" disabled={!reason} loading={loading} onClick={handleCancel}>
            {t('cancelAppt.confirmBtn')}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            disabled={loading}
            onClick={() => navigate('/sucesso-manter-agendamento')}
          >
            {t('cancelAppt.keepBtn')}
          </Button>
        </div>
      </StickyActionBar>
    </div>
  );
}
