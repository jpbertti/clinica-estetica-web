import { useNavigate } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { useT } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

export default function SucessoCancelamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const goHome = () => navigate('/agenda', { replace: true });

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="relative flex items-center py-4 px-4 md:px-6 lg:px-8">
          <div className="w-12" />
          <h1
            className="flex-1 text-center text-base font-bold tracking-[1.2px] md:text-lg"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('succ.cancel.header')}
          </h1>
          <button
            onClick={goHome}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label={t('common.fechar')}
          >
            <X className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          </button>
        </header>
        <div className="border-b" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />

        {/* Content */}
        <div className="flex flex-col items-center py-10 text-center md:py-16 px-4 md:px-6 lg:px-8">
          <div
            className="anim-pop flex h-[70px] w-[70px] items-center justify-center rounded-full"
            style={{ backgroundColor: `${COLOR_ACCENT}1A` }}
          >
            <Check className="h-9 w-9" style={{ color: COLOR_ACCENT }} />
          </div>
          <h2
            className="mt-6 font-display text-3xl font-bold leading-tight md:text-[32px]"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('succ.cancel.line1')}
            <br />
            {t('succ.cancel.line2')}
          </h2>
          <div
            className="mt-4 h-[2px] w-10"
            style={{ backgroundColor: `${COLOR_ACCENT}80` }}
          />
          <p
            className="mt-6 max-w-md text-sm leading-relaxed"
            style={{ color: `${COLOR_PRIMARY}B3` }}
          >
            {t('succ.cancel.desc')}
          </p>

          {/* Aesthetic image */}
          <div className="mt-12 w-full overflow-hidden rounded-[24px]">
            <img
              src="https://images.unsplash.com/photo-1544161515-4ab6ce6db874?ixlib=rb-1.2.1&auto=format&fit=crop&w=800&q=80"
              alt=""
              className="h-[220px] w-full object-cover md:h-[280px]"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <button
            onClick={goHome}
            className="mt-12 w-full rounded-[15px] py-4 text-base font-bold text-white"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {t('succ.backHome')}
          </button>
        </div>

        <div className="h-10" />
      </div>
    </div>
  );
}
