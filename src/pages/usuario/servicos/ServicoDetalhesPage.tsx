import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange, Sparkles, SearchX } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Dinheiro = iconeSistema('dinheiro');
const Relogio = iconeSistema('relogio');
import { isServicePromo } from '@/types/models';
import { moeda, dataBR } from '@/utils/format';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useT, useI18n } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { servicesRepo } from '@/repositories/services';
import type { EstadoServico } from '@/types/navegacao';


export default function ServicoDetalhesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const doEstado = (useLocation().state as EstadoServico | null)?.service;
  // Aberto por link (aviso de retorno, e-mail): ?id= do serviço, sem o state.
  const id = useSearchParams()[0].get('id');
  const { data: doLink, isLoading } = useQuery({
    queryKey: ['servico', 'link', id],
    enabled: !doEstado && !!id,
    queryFn: () => servicesRepo.getById(id as string),
  });
  const service = doEstado ?? (doLink?.ativo ? doLink : null);

  if (!doEstado && id && isLoading) return <Loading variant="simples" />;

  if (!service) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<SearchX />}
        title={t('appCliente.svc.notFound')}
        description={t('naoEncontrado.svcDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }


  const promo = isServicePromo(service);

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-7rem)] flex-col md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl">
        <div className="gutter pt-6">
          <PageHeader back title={t('appCliente.svc.title')} className="mb-0" />
        </div>

        {/* Main card */}
        <div className="px-4 py-4 md:px-6 lg:px-8">
          <div
            className="overflow-hidden rounded-[30px] bg-bg-card shadow-elev"
          >
            {/* Layout: mobile = stack, desktop (lg+) = 2 columns */}
            <div className="lg:grid lg:grid-cols-2 lg:gap-0">
              {/* Image */}
              <div className="lg:h-full">
                {service.imagemUrl ? (
                  <img loading="eager"
                    src={service.imagemUrl}
                    alt={service.nome}
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[500px]"
                  />
                ) : (
                  <div
                    className="flex h-32 w-full items-center justify-center bg-accent/10 md:h-[300px] lg:h-full lg:min-h-[500px]"
                  >
                    <Sparkles className="h-10 w-10 text-accent-bright md:h-16 md:w-16" />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {/* Chips */}
                <div className="flex flex-wrap items-center gap-2">
                  {service.categoriaNome && (
                    <span
                      className="rounded-full px-3 py-1.5 text-xs font-semibold bg-accent/10 text-accent"
                    >
                      {service.categoriaNome}
                    </span>
                  )}
                  {promo && (
                    <span
                      className="rounded-full px-3 py-1.5 text-xs font-semibold bg-status-error/10 text-status-error"
                    >
                      {t('appCliente.svc.offer')}
                    </span>
                  )}
                </div>

                {/* Title */}
                <h2
                  className="mt-4 font-display text-2xl font-bold leading-tight md:text-3xl text-primary"
                >
                  {service.nome}
                </h2>

                {/* Detail cards */}
                <div className="mt-6 flex flex-col gap-3">
                  <DetailCard
                    icon={<Dinheiro />}
                    label={t('appCliente.svc.investment')}
                    value={
                      promo
                        ? moeda(service.precoPromocional!)
                        : moeda(service.preco)
                    }
                    subtitle={promo ? `${t('appCliente.svc.fromPrefix')}${moeda(service.preco)}` : undefined}
                  />
                  {promo && service.dataInicioPromocao && service.dataFimPromocao && (
                    <DetailCard
                      icon={<CalendarRange className="h-5 w-5 text-primary" />}
                      label={t('appCliente.svc.promoPeriod')}
                      value={`${dataBR(service.dataInicioPromocao, lang)}${t('appCliente.svc.until')}${dataBR(service.dataFimPromocao, lang)}`}
                    />
                  )}
                  <DetailCard
                    icon={<Relogio />}
                    label={t('appCliente.svc.duration')}
                    value={`${service.duracaoMinutos} ${t('appCliente.svc.minutes')}`}
                  />
                </div>

                {/* Divider + Description */}
                <div className="mt-8 border-t border-divider" />
                <div className="mt-6">
                  <h3
                    className="font-display text-xl font-bold text-primary"
                  >
                    {t('appCliente.svc.about')}
                  </h3>
                  <p
                    className="mt-3 text-base leading-relaxed text-ink-light"
                  >
                    {service.descricao ?? t('appCliente.svc.noDesc')}
                  </p>
                </div>

                {/* Desktop CTA (inline within content) */}
                <button type="button"
                  onClick={() => navigate(`${prefix}/agendamento`, { state: { service } })}
                  className="inline-flex items-center justify-center mt-8 hidden w-full rounded-xl h-12 text-base font-semibold text-white lg:inline-flex bg-primary"
                >
                  {t('appCliente.svc.bookNow')}
                </button>
              </div>
            </div>
          </div>
        </div>

        <StickyActionBar mobileOnly stack>
          <button type="button"
            onClick={() => navigate(`${prefix}/agendamento`, { state: { service } })}
            className="inline-flex items-center justify-center w-full rounded-xl h-12 text-base font-semibold text-white bg-primary"
          >
            {t('appCliente.svc.bookNow')}
          </button>
        </StickyActionBar>

        <div className="h-8 lg:h-12" />
      </div>
    </div>
  );
}

function DetailCard({
  icon,
  label,
  value,
  subtitle,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-3 rounded-[15px] bg-bg-card p-4 ${className ?? ''}`}>
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10"
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="meta-label"
        >
          {label}
        </p>
        <p
          className="text-base font-bold text-primary"
        >
          {value}
        </p>
        {subtitle && (
          <p className="text-xs text-ink/30 line-through">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
