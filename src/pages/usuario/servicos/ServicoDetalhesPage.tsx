import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarRange,
  ChevronLeft,
  Clock,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ServiceModel } from '@/types/models';
import { isServicePromo } from '@/types/models';
import { currency } from '@/utils/format';
import { useClinicSelection } from '@/stores/clinicSelection';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

export default function ServicoDetalhesPage() {
  const navigate = useNavigate();
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const service = (useLocation().state as any)?.service as ServiceModel | undefined;

  if (!service) {
    return (
      <div className="p-6">
        <p className="text-sm text-ink-muted">Serviço não encontrado.</p>
        <button
          onClick={() => navigate(`${prefix}/servicos`)}
          className="mt-3 text-primary underline"
        >
          Voltar
        </button>
      </div>
    );
  }

  const promo = isServicePromo(service);

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto w-full max-w-5xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <button
            onClick={() => navigate(-1)}
            className="-ml-1.5 rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ChevronLeft className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Detalhes do Serviço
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
            {/* Layout: mobile = stack, desktop (lg+) = 2 columns */}
            <div className="lg:grid lg:grid-cols-2 lg:gap-0">
              {/* Image */}
              <div className="lg:h-full">
                {service.imagemUrl ? (
                  <img
                    src={service.imagemUrl}
                    alt={service.nome}
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[500px]"
                  />
                ) : (
                  <div
                    className="flex h-[250px] w-full items-center justify-center md:h-[300px] lg:h-full lg:min-h-[500px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                  >
                    <Sparkles className="h-20 w-20" style={{ color: COLOR_PRIMARY }} />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {/* Chips */}
                <div className="flex flex-wrap items-center gap-2">
                  {service.categoriaNome && (
                    <span
                      className="rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[1.2px]"
                      style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
                    >
                      {service.categoriaNome}
                    </span>
                  )}
                  {promo && (
                    <span
                      className="rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[1.2px]"
                      style={{ backgroundColor: 'rgba(239,68,68,0.1)', color: '#EF4444' }}
                    >
                      Oferta
                    </span>
                  )}
                </div>

                {/* Title */}
                <h2
                  className="mt-4 font-display text-2xl font-bold leading-tight md:text-3xl"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {service.nome}
                </h2>

                {/* Detail cards */}
                <div className="mt-6 space-y-3">
                  <DetailCard
                    icon={<Wallet className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label="Investimento"
                    value={
                      promo
                        ? currency(service.precoPromocional!)
                        : currency(service.preco)
                    }
                    subtitle={promo ? `De ${currency(service.preco)}` : undefined}
                  />
                  {promo && service.dataInicioPromocao && service.dataFimPromocao && (
                    <DetailCard
                      icon={<CalendarRange className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                      label="Período Promocional"
                      value={`${formatDateBR(service.dataInicioPromocao)} até ${formatDateBR(service.dataFimPromocao)}`}
                    />
                  )}
                  <DetailCard
                    icon={<Clock className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label="Duração Estimada"
                    value={`${service.duracaoMinutos} minutos`}
                  />
                </div>

                {/* Divider + Description */}
                <div className="mt-8 border-t border-[#F0F0F0]" />
                <div className="mt-6">
                  <h3
                    className="font-display text-xl font-bold"
                    style={{ color: COLOR_PRIMARY }}
                  >
                    Sobre o Procedimento
                  </h3>
                  <p
                    className="mt-3 text-[15px] leading-relaxed"
                    style={{ color: 'rgba(0,0,0,0.6)' }}
                  >
                    {service.descricao ?? 'Sem descrição disponível para este procedimento.'}
                  </p>
                </div>

                {/* Desktop CTA (inline within content) */}
                <button
                  onClick={() => navigate(`${prefix}/agendamento`, { state: { service } })}
                  className="mt-8 hidden w-full rounded-[15px] py-4 text-base font-bold uppercase tracking-wide text-white lg:block"
                  style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
                >
                  Reservar Agora
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / tablet sticky bottom bar */}
        <div
          className="sticky bottom-0 z-20 px-4 py-4 md:px-6 lg:hidden"
          style={{
            backgroundColor: COLOR_BG,
            boxShadow: '0 -10px 20px rgba(0,0,0,0.04)',
          }}
        >
          <button
            onClick={() => navigate(`${prefix}/agendamento`, { state: { service } })}
            className="w-full rounded-[15px] py-4 text-base font-bold uppercase tracking-wide text-white"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            Reservar Agora
          </button>
        </div>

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
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-[15px] p-4" style={{ backgroundColor: '#F9F9F9' }}>
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
        style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="text-[10px] font-bold uppercase tracking-[1px]"
          style={{ color: COLOR_ACCENT }}
        >
          {label}
        </p>
        <p
          className="text-[16px] font-bold"
          style={{ color: COLOR_PRIMARY }}
        >
          {value}
        </p>
        {subtitle && (
          <p className="text-[12px] text-ink/30 line-through">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

function formatDateBR(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR');
}
