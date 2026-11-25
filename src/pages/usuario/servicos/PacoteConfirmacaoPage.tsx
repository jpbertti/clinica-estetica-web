import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, Layers, Package, User, Wallet } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import type { PacoteTemplateModel, ProfessionalModel } from '@/types/models';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { Loading } from '@/components/common/Loading';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { COLOR_ACCENT, COLOR_INK, COLOR_PRIMARY } from '@/theme/tokens';


export default function PacoteConfirmacaoPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const location = useLocation();
  const pacote = (location.state as any)?.pacote as PacoteTemplateModel | undefined;

  const [professionals, setProfessionals] = useState<ProfessionalModel[]>([]);
  const [selectedProf, setSelectedProf] = useState<ProfessionalModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pacote) return;
    (async () => {
      try {
        const list = await professionalsRepo.listByPackage(pacote.id);
        setProfessionals(list);
      } catch (e: any) {
        setError(t('bk.loadProfsError') + (e?.message ?? ''));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacote]);

  if (!pacote) {
    return (
      <div className="p-6">
        <p className="text-sm text-ink-muted">{t('cli.pkgd.notFound')}</p>
        <button type="button" onClick={() => navigate(`${prefix}/servicos`)} className="mt-3 text-primary underline">
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const promo =
    pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;

  // Selecionar o profissional exige login (o pacote é contratado por cliente).
  // Sem login, manda pro /login preservando o retorno (com o pacote no state).
  const selecionarProf = (p: ProfessionalModel) => {
    if (!userId) {
      navigate('/login', { state: { from: location.pathname, fromState: { pacote } } });
      return;
    }
    setSelectedProf(p);
  };

  const confirmar = async () => {
    if (!selectedProf || !userId || !clinicaId) return;
    setSaving(true);
    setError(null);
    try {
      const contrato = await packagesRepo.hire(clinicaId, userId, pacote, {
        profissionalId: selectedProf.id,
      });
      navigate(`${prefix}/pacote-sessao-selecao`, {
        state: {
          pacote,
          profissional: selectedProf,
          contratoId: contrato.id,
          sessaoNumero: 1,
        },
      });
    } catch (e: any) {
      setError(t('cli.pkgc.confirmError') + (e?.message ?? ''));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100dvh-80px)] flex-col md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.pkgc.title')} className="mb-0" />
        </div>

        {/* Main card */}
        <div className="px-4 py-4 md:px-6 lg:px-8">
          <div
            className="overflow-hidden rounded-[30px] bg-bg-card shadow-elev"
          >
            <div className="lg:grid lg:grid-cols-2 lg:gap-0">
              {/* Image */}
              <div className="lg:h-full">
                {pacote.imagemUrl ? (
                  <img loading="lazy" decoding="async"
                    src={pacote.imagemUrl}
                    alt={pacote.titulo}
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[600px]"
                  />
                ) : (
                  <div
                    className="flex h-[250px] w-full items-center justify-center md:h-[300px] lg:h-full lg:min-h-[600px] bg-primary/10"
                  >
                    <Package className="h-20 w-20 text-primary" />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {/* Title centralized */}
                <h2
                  className="text-center font-display text-2xl font-bold leading-tight md:text-3xl text-primary"
                >
                  {pacote.titulo}
                </h2>

                {/* Detail cards */}
                <div className="mt-6 space-y-3">
                  <DetailCardStacked
                    icon={<Layers className="h-5 w-5 text-primary" />}
                    label={t('cli.pkgc.sessions')}
                    value={`${pacote.quantidadeSessoes} ${t('cli.pkgc.units')}`}
                  />
                  <DetailCardStacked
                    icon={<Wallet className="h-5 w-5 text-primary" />}
                    label={t('cli.pkgd.totalInvestment')}
                    value={
                      promo
                        ? currency(pacote.precoPromocional!)
                        : currency(pacote.valorTotal)
                    }
                    subtitle={promo ? `${t('cli.svc.fromPrefix')}${currency(pacote.valorTotal)}` : undefined}
                  />
                </div>

                {/* Choose professional */}
                <div className="mt-6">
                  <p
                    className="text-xs font-semibold text-black/25"
                  >
                    {t('cli.pkgc.chooseProf')}
                  </p>
                  <div className="mt-3">
                    {loading ? (
                      <Loading />
                    ) : professionals.length === 0 ? (
                      <p className="py-6 text-center text-sm text-ink-muted">
                        {t('cli.pkgc.noProfs')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {professionals.map((p) => (
                          <SelectableProfessional
                            key={p.id}
                            prof={p}
                            selected={selectedProf?.id === p.id}
                            onClick={() => selecionarProf(p)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Divider */}
                <div className="mt-6 border-t border-divider" />

                {/* Total summary */}
                <div className="flex items-center justify-between py-6">
                  <span className="text-base text-black/55">{t('apd.totalPackage')}</span>
                  <div className="flex flex-col items-end">
                    {promo && (
                      <span className="text-sm line-through text-black/30">
                        {currency(pacote.valorTotal)}
                      </span>
                    )}
                    <span
                      className="font-display text-2xl font-bold"
                      style={{ color: promo ? COLOR_ACCENT : COLOR_PRIMARY }}
                    >
                      {currency(promo ? pacote.precoPromocional! : pacote.valorTotal)}
                    </span>
                  </div>
                </div>

                {/* Desktop CTA inline */}
                <button type="button"
                  disabled={!selectedProf || saving}
                  onClick={confirmar}
                  className="inline-flex items-center justify-center mt-2 hidden w-full rounded-xl h-12 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 lg:inline-flex bg-primary"
                >
                  {saving ? (
                    <Spinner size="sm" className="text-white" />
                  ) : (
                    t('cfm.confirmBtn')
                  )}
                </button>

                {error && (
                  <p className="mt-3 text-sm font-semibold text-status-error">{error}</p>
                )}
              </div>
            </div>
          </div>

          {/* Fine print */}
          <p
            className="mt-8 text-center text-xs leading-relaxed text-ink-light"
          >
            {t('cli.pkgc.finePrint')}
          </p>
        </div>

        <StickyActionBar mobileOnly stack>
          <button type="button"
            disabled={!selectedProf || saving}
            onClick={confirmar}
            className="flex w-full items-center justify-center rounded-xl h-12 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 bg-primary"
          >
            {saving ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('cfm.confirmBtn')
            )}
          </button>
        </StickyActionBar>

        <div className="h-8 lg:h-12" />
      </div>
    </div>
  );
}

/* ============== Sub-components ============== */

function DetailCardStacked({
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
    <div
      className="flex items-center gap-4 rounded-[15px] p-4 bg-bg-card"
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10"
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="text-xs font-semibold text-black/25"
        >
          {label}
        </p>
        <p
          className="text-sm font-bold text-ink"
        >
          {value}
        </p>
        {subtitle && (
          <p className="text-xs line-through text-black/25">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

function SelectableProfessional({
  prof,
  selected,
  onClick,
}: {
  prof: ProfessionalModel;
  selected: boolean;
  onClick: () => void;
}) {
  const t = useT();
  return (
    <button type="button"
      onClick={onClick}
      className={cn('bg-bg-card', 
        'flex w-full items-center gap-4 rounded-[15px] p-4 transition'
      )} style={{ border: `2px solid ${selected ? COLOR_ACCENT : 'transparent'}` }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-divider"
      >
        {prof.avatarUrl ? (
          <img loading="lazy" decoding="async" src={prof.avatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <User className="h-5 w-5 text-black/40" />
        )}
      </div>
      <div className="flex-1 text-left">
        <p
          className="text-xs font-semibold text-black/25"
        >
          {t('common.profissional')}
        </p>
        <p
          className="text-sm font-bold"
          style={{ color: selected ? COLOR_PRIMARY : COLOR_INK }}
        >
          {prof.nomeCompleto}
        </p>
        <p
          className="meta-label"
        >
          {prof.cargo ?? t('bk.specialist')}
        </p>
      </div>
      {selected ? (
        <CheckCircle2 className="h-5 w-5 text-accent-bright" />
      ) : (
        <Circle className="h-5 w-5 text-black/15" />
      )}
    </button>
  );
}
