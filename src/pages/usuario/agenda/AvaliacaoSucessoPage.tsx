import { useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Star, User, X } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import { useAppConfig } from '@/stores/appConfig';
import { useT } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';
const COLOR_SOFT_GREEN = '#6E8F7B';

export default function AvaliacaoSucessoPage() {
  const navigate = useNavigate();
  const t = useT();
  const locState = useLocation().state as
    | { appointment?: AppointmentModel; nota?: number }
    | null;
  const appointment = locState?.appointment;
  const nota = Math.max(0, Math.min(5, Math.round(locState?.nota ?? 0)));
  const { nomeComercial } = useAppConfig();

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        <header className="relative flex items-center px-6 py-5">
          <button
            onClick={() => navigate('/inicio', { replace: true })}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label={t('common.fechar')}
          >
            <X className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-lg font-bold tracking-[2px] md:text-xl"
            style={{ color: COLOR_PRIMARY }}
          >
            FEEDBACK
          </h1>
        </header>

        <div className="flex flex-col items-center px-8 py-10 text-center md:py-14">
          <div
            className="flex h-[120px] w-[120px] items-center justify-center rounded-full"
            style={{
              backgroundColor: COLOR_PRIMARY,
              boxShadow: `0 10px 20px ${COLOR_PRIMARY}33`,
            }}
          >
            <Star className="h-16 w-16 text-white" fill="currentColor" />
          </div>

          <h2
            className="mt-10 font-display text-[32px] font-bold md:text-[36px]"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('succ.review.title')}
          </h2>
          <p
            className="mt-4 max-w-md text-sm leading-relaxed"
            style={{ color: COLOR_SOFT_GREEN }}
          >
            {t('succ.review.descA')}{nomeComercial}{t('succ.review.descB')}
          </p>

          {appointment && (
            <div
              className="mt-12 w-full rounded-[20px] bg-white p-6"
              style={{
                border: `1px solid ${COLOR_ACCENT}1A`,
                boxShadow: `0 5px 15px ${COLOR_PRIMARY}0D`,
              }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="text-[10px] font-extrabold uppercase tracking-[1.5px]"
                  style={{ color: COLOR_ACCENT }}
                >
                  {t('succ.review.summary')}
                </span>
                <div className="flex">
                  {[0, 1, 2, 3, 4].map((i) => {
                    const filled = i < nota;
                    return (
                      <Star
                        key={i}
                        className="h-3.5 w-3.5"
                        style={{
                          color: filled ? COLOR_ACCENT : `${COLOR_ACCENT}66`,
                          fill: filled ? COLOR_ACCENT : 'transparent',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
              <h3
                className="mt-5 text-left font-display text-xl font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                {appointment.servicoNome ?? t('succ.review.procedure')}
              </h3>
              <div className="mt-3 flex items-center gap-3">
                {appointment.profissionalAvatar ? (
                  <img
                    src={appointment.profissionalAvatar}
                    alt=""
                    className="h-8 w-8 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                  >
                    <User className="h-4 w-4" style={{ color: COLOR_PRIMARY }} />
                  </div>
                )}
                <span
                  className="text-sm font-medium italic"
                  style={{ color: COLOR_SOFT_GREEN }}
                >
                  {appointment.profissionalNome ?? t('common.profissional')}
                </span>
              </div>
            </div>
          )}

          <div className="mt-10 flex w-full items-center gap-4">
            <div
              className="h-px flex-1"
              style={{
                background: `linear-gradient(to right, transparent, ${COLOR_ACCENT}66)`,
              }}
            />
            <Sparkles className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
            <div
              className="h-px flex-1"
              style={{
                background: `linear-gradient(to left, transparent, ${COLOR_ACCENT}66)`,
              }}
            />
          </div>
        </div>

        <div className="px-8 pb-10">
          <button
            onClick={() => navigate('/inicio', { replace: true })}
            className="w-full rounded-[15px] py-4 text-base font-extrabold uppercase tracking-[1.5px] text-white"
            style={{ backgroundColor: COLOR_PRIMARY }}
          >
            {t('succ.backHome')}
          </button>
          <button
            onClick={() => navigate('/historico-avaliacoes')}
            className="mt-4 w-full py-3 text-sm font-bold tracking-[0.5px]"
            style={{ color: COLOR_ACCENT }}
          >
            {t('succ.review.viewMine')}
          </button>
        </div>
      </div>
    </div>
  );
}
