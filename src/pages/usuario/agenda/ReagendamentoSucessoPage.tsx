import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, CalendarPlus, Clock, User } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AppointmentModel } from '@/types/models';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { ResultScreen } from '@/components/common/ResultScreen';
import { dataLonga, horaMin } from '@/utils/format';

export default function ReagendamentoSucessoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const state = useLocation().state as {
    appointment?: AppointmentModel;
    newDateTime?: string;
  };
  const appointment = state?.appointment;
  const newDateTime = state?.newDateTime ? new Date(state.newDateTime) : new Date();

  const goHome = () => navigate('/agenda', { replace: true });


  const addToGoogle = () => {
    if (!appointment) return;
    const start = newDateTime;
    const end = new Date(start.getTime() + (appointment.servicoDuracao ?? 60) * 60000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const title = encodeURIComponent(appointment.servicoNome ?? t('sucesso.resch.eventTitle'));
    window.open(
      `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${fmt(start)}/${fmt(end)}`,
      '_blank',
    );
  };

  return (
    <ResultScreen
      onClose={goHome}
      title={t('sucesso.resch.title')}
      description={t('sucesso.resch.desc')}
      primary={<Button size="lg" className="w-full" onClick={goHome}>{t('sucesso.backHome')}</Button>}
      secondary={
        appointment && (
          <Button size="lg" variant="outline" className="w-full" leftIcon={<CalendarPlus className="h-5 w-5" />} onClick={addToGoogle}>
            {t('sucesso.resch.addGoogle')}
          </Button>
        )
      }
    >
      {appointment && (
        <div className="rounded-2xl bg-bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="meta-label">{t('sucesso.resch.newTime')}</span>
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {t('sucesso.resch.confirmed')}
            </span>
          </div>
          <h3 className="mt-4 font-display text-xl font-bold text-primary">
            {appointment.servicoNome ?? t('comum.servico')}
          </h3>
          <div className="mt-4 space-y-3">
            <InfoRow icon={<CalendarDays className="h-4 w-4" />} text={dataLonga(newDateTime, lang)} />
            <InfoRow icon={<Clock className="h-4 w-4" />} text={horaMin(newDateTime)} />
            <InfoRow icon={<User className="h-4 w-4" />} text={appointment.profissionalNome ?? t('comum.profissional')} />
          </div>
        </div>
      )}
    </ResultScreen>
  );
}

function InfoRow({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-ink-muted">
      <span className="text-primary/50">{icon}</span>
      <span className="num">{text}</span>
    </div>
  );
}
