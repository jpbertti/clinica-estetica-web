import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarRange,
  CheckCircle2,
  Package,
  Repeat,
  Wallet,
} from 'lucide-react';
import type { PacoteTemplateModel } from '@/types/models';
import { currency } from '@/utils/format';
import { useClinicSelection } from '@/stores/clinicSelection';
import { BackButton } from '@/components/common/BackButton';
import { useT, useI18n } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_ACCENT_INK = '#8A6A3B'; // dourado para texto
const COLOR_BG = '#F6F4EF';

export default function PacoteDetalhesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const pacote = (useLocation().state as any)?.pacote as PacoteTemplateModel | undefined;

  if (!pacote) {
    return (
      <div className="p-6">
        <p className="text-sm text-ink-muted">{t('cli.pkgd.notFound')}</p>
        <button
          onClick={() => navigate(`${prefix}/servicos`)}
          className="mt-3 text-primary underline"
        >
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const formatDateBR = (iso: string) => new Date(iso).toLocaleDateString(lang);

  const promo =
    pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-80px)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <BackButton className="-ml-1.5" />
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.pkgd.title')}
          </h1>
          <div className="w-9 shrink-0" />
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        {/* Main card */}
        <div className="px-4 py-4 md:px-6 lg:px-8">
          <div
            className="overflow-hidden rounded-[30px] bg-white"
            style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}
          >
            <div className="lg:grid lg:grid-cols-2 lg:gap-0">
              {/* Image */}
              <div className="lg:h-full">
                {pacote.imagemUrl ? (
                  <img
                    src={pacote.imagemUrl}
                    alt={pacote.titulo}
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[500px]"
                  />
                ) : (
                  <div
                    className="flex h-[250px] w-full items-center justify-center md:h-[300px] lg:h-full lg:min-h-[500px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                  >
                    <Package className="h-20 w-20" style={{ color: COLOR_PRIMARY }} />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {/* Single badge */}
                <span
                  className="inline-block rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[1.2px]"
                  style={
                    promo
                      ? { backgroundColor: 'rgba(239,68,68,0.1)', color: '#EF4444' }
                      : { backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT_INK }
                  }
                >
                  {promo ? t('cli.svc.offer') : t('cli.pkgd.exclusive')}
                </span>

                {/* Title */}
                <h2
                  className="mt-4 font-display text-2xl font-bold leading-tight md:text-3xl"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {pacote.titulo}
                </h2>

                {/* Detail cards */}
                <div className="mt-6 space-y-3">
                  <DetailCardInline
                    icon={<Wallet className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label={t('cli.pkgd.totalInvestment')}
                    value={
                      promo
                        ? currency(pacote.precoPromocional!)
                        : currency(pacote.valorTotal)
                    }
                    subtitle={promo ? `${t('cli.svc.fromPrefix')}${currency(pacote.valorTotal)}` : undefined}
                  />
                  {promo && pacote.dataInicioPromocao && pacote.dataFimPromocao && (
                    <DetailCardInline
                      icon={<CalendarRange className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                      label={t('cli.svc.promoPeriod')}
                      value={`${formatDateBR(pacote.dataInicioPromocao)}${t('cli.svc.until')}${formatDateBR(pacote.dataFimPromocao)}`}
                    />
                  )}
                  <DetailCardInline
                    icon={<Repeat className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label={t('cli.pkgd.totalSessions')}
                    value={`${pacote.quantidadeSessoes} ${t('cli.pkgd.sessions')}`}
                  />
                </div>

                {/* Divider + Description */}
                <div className="mt-8 border-t border-[#F0F0F0]" />
                <div className="mt-6">
                  <h3
                    className="font-display text-xl font-bold"
                    style={{ color: COLOR_PRIMARY }}
                  >
                    {t('cli.pkgd.about')}
                  </h3>
                  <p
                    className="mt-3 text-[15px] leading-relaxed"
                    style={{ color: 'rgba(0,0,0,0.6)' }}
                  >
                    {pacote.descricao ?? t('cli.pkgd.aboutDefault')}
                  </p>
                </div>

                {/* Includes list */}
                {pacote.servicos && pacote.servicos.length > 0 && (
                  <div className="mt-8">
                    <h3
                      className="text-[18px] font-bold"
                      style={{ color: COLOR_PRIMARY }}
                    >
                      {t('cli.pkgd.included')}
                    </h3>
                    <ul className="mt-4 space-y-3">
                      {pacote.servicos.map((s) => (
                        <li key={s.servicoId}>
                          <div
                            className="flex items-center gap-3 rounded-[12px] bg-white p-3"
                            style={{ border: '1px solid #F0F0F0' }}
                          >
                            <CheckCircle2
                              className="h-5 w-5 shrink-0"
                              style={{ color: COLOR_ACCENT }}
                            />
                            <div className="flex-1 min-w-0">
                              <p
                                className="text-[14px] font-bold"
                                style={{ color: COLOR_PRIMARY }}
                              >
                                {s.nome ?? t('cli.pkgd.procedureSession')}
                              </p>
                              <p className="text-[12px] text-black/45">
                                {s.quantidade} {t('cli.pkgd.sessions')}
                              </p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Desktop CTA inline */}
                <button
                  onClick={() => navigate(`${prefix}/pacote-confirmacao`, { state: { pacote } })}
                  className="mt-8 hidden w-full rounded-[15px] py-4 text-base font-bold uppercase tracking-wide text-white lg:block"
                  style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
                >
                  {t('cli.pkgd.choose')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile/tablet sticky bottom bar */}
        <div
          className="sticky bottom-0 z-20 px-4 py-4 md:px-6 lg:hidden"
          style={{
            backgroundColor: COLOR_BG,
            boxShadow: '0 -10px 20px rgba(0,0,0,0.04)',
          }}
        >
          <button
            onClick={() => navigate(`${prefix}/pacote-confirmacao`, { state: { pacote } })}
            className="w-full rounded-[15px] py-4 text-base font-bold uppercase tracking-wide text-white"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {t('cli.pkgd.choose')}
          </button>
        </div>

        <div className="h-8 lg:h-12" />
      </div>
    </div>
  );
}

function DetailCardInline({
  icon,
  label,
  value,
  subtitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  subtitle?: string;
}) {
  const hasSubtitle = !!subtitle;
  return (
    <div
      className="flex items-center gap-4 rounded-[15px] p-4"
      style={{ backgroundColor: '#F9F9F9' }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
        style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="text-[10px] font-bold uppercase tracking-[1px]"
          style={{ color: 'rgba(0,0,0,0.26)' }}
        >
          {label}
        </p>
        <div className="flex items-baseline gap-2">
          <p
            className="text-[14px] font-bold"
            style={{ color: hasSubtitle ? COLOR_ACCENT : 'rgba(0,0,0,0.87)' }}
          >
            {value}
          </p>
          {hasSubtitle && (
            <p className="text-[10px] line-through text-black/30">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
