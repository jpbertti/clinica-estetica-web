import { useNavigate } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';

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
        <div className="gutter pt-6">
          <PageHeader
            title={t('succ.cancel.header')}
            className="mb-0"
            actions={
              <button onClick={goHome} className="icon-btn press -mr-2" aria-label={t('common.fechar')}>
                <X className="h-6 w-6" />
              </button>
            }
          />
        </div>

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
            className="inline-flex items-center justify-center mt-12 w-full rounded-xl h-12 text-base font-semibold text-white"
            style={{ backgroundColor: COLOR_PRIMARY}}
          >
            {t('succ.backHome')}
          </button>
        </div>

        <div className="h-10" />
      </div>
    </div>
  );
}
