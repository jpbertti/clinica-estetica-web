import { useLocation, useNavigate } from 'react-router-dom';
import { Star, User } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import { useAppConfig } from '@/stores/appConfig';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { ResultScreen } from '@/components/common/ResultScreen';

export default function AvaliacaoSucessoPage() {
  const navigate = useNavigate();
  const t = useT();
  const locState = useLocation().state as
    | { appointment?: AppointmentModel; nota?: number }
    | null;
  const appointment = locState?.appointment;
  const nota = Math.max(0, Math.min(5, Math.round(locState?.nota ?? 0)));
  const { nomeComercial } = useAppConfig();
  const goHome = () => navigate('/inicio', { replace: true });

  return (
    <ResultScreen
      onClose={goHome}
      icon={<Star fill="currentColor" />}
      title={t('sucesso.review.title')}
      description={<>{t('sucesso.review.descA')}{nomeComercial}{t('sucesso.review.descB')}</>}
      primary={<Button size="lg" className="w-full" onClick={goHome}>{t('sucesso.backHome')}</Button>}
      secondary={
        <button type="button" onClick={() => navigate('/historico-avaliacoes')} className="link-action w-full py-3 text-sm">
          {t('sucesso.review.viewMine')}
        </button>
      }
    >
      {appointment && (
        <div className="rounded-2xl bg-bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="meta-label">{t('sucesso.review.summary')}</span>
            <div className="flex" aria-label={`${nota}/5`}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Star
                  key={i}
                  className={i < nota ? 'h-4 w-4 fill-accent text-accent-bright' : 'h-4 w-4 text-accent-bright/40'}
                />
              ))}
            </div>
          </div>
          <h3 className="mt-4 font-display text-xl font-bold text-primary">
            {appointment.servicoNome ?? t('sucesso.review.procedure')}
          </h3>
          <div className="mt-3 flex items-center gap-3">
            {appointment.profissionalAvatar ? (
              <img loading="lazy" decoding="async" src={appointment.profissionalAvatar} alt="" className="h-8 w-8 rounded-full object-cover" />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                <User className="h-4 w-4" />
              </div>
            )}
            <span className="text-sm text-ink-muted">
              {appointment.profissionalNome ?? t('comum.profissional')}
            </span>
          </div>
        </div>
      )}
    </ResultScreen>
  );
}
