import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SearchX, Sparkles, UserX } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import type { ProfessionalModel } from '@/types/models';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { FlowSteps } from '@/components/common/FlowSteps';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { PASSOS_PACOTE } from '@/hooks/usePassosReserva';
import { humanizeError } from '@/lib/errors';
import type { EstadoServico } from '@/types/navegacao';

export default function PacoteConfirmacaoPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const location = useLocation();
  const pacote = (location.state as EstadoServico | null)?.pacote;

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
      } catch (e) {
        setError(humanizeError(e, t('reserva.loadProfsError')));
      } finally {
        setLoading(false);
      }
    })();
  }, [pacote, t]);

  if (!pacote) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<SearchX />}
        title={t('appCliente.pkgd.notFound')}
        description={t('naoEncontrado.svcDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }

  const promo = pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;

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
          // Veio do fluxo de contratação: a tela das sessões mostra o passo 2 de 2.
          doFluxo: true,
        },
      });
    } catch (e) {
      setError(humanizeError(e, t('appCliente.pkgc.confirmError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <FlowSteps passos={PASSOS_PACOTE} atual="contratar" />
        <PageHeader back fit title={t('appCliente.pkgc.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Resumo do pacote */}
          <section>
            <p className="eyebrow">{t('appCliente.pkgc.summaryEyebrow')}</p>
            <div className="mt-2 overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="flex items-center gap-4 px-5 py-4">
                {pacote.imagemUrl ? (
                  <img
                    loading="eager"
                    decoding="async"
                    src={pacote.imagemUrl}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-bright">
                    <Sparkles className="h-6 w-6" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold leading-snug text-primary">{pacote.titulo}</p>
                  <p className="text-sm text-ink-muted">
                    <span className="num">{pacote.quantidadeSessoes}</span> {t('appCliente.pkgd.sessions')}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-divider px-5 py-4">
                <span className="eyebrow-sm">{t('agendamentoDetalhe.totalPackage')}</span>
                <span className="flex items-baseline gap-2">
                  {promo && (
                    <span className="num text-sm text-ink-muted line-through">{moeda(pacote.valorTotal)}</span>
                  )}
                  <span className="num text-xl font-bold text-primary">
                    {moeda(promo ? pacote.precoPromocional! : pacote.valorTotal)}
                  </span>
                </span>
              </div>
            </div>
          </section>

          {/* Quem vai atender */}
          <section>
            <p className="eyebrow">{t('reserva.whoAttends')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.pkgc.chooseProf')}</h2>

            {loading ? (
              <div className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {[0, 1].map((i) => (
                  <div key={i} className="flex items-center gap-4 px-5 py-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-40 rounded-full" />
                      <Skeleton className="h-3 w-24 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : professionals.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-bg-card shadow-card">
                <EmptyState variant="compact" icon={<UserX />} title={t('appCliente.pkgc.noProfs')} />
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label={t('appCliente.pkgc.chooseProf')}
                className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card"
              >
                {professionals.map((p) => {
                  const ativo = selectedProf?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={ativo}
                      onClick={() => selecionarProf(p)}
                      className={cn(
                        'flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast',
                        ativo ? 'bg-primary/5' : 'hover:bg-bg',
                      )}
                    >
                      <Avatar src={p.avatarUrl} name={p.nomeCompleto} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-lg font-bold text-primary">{p.nomeCompleto}</p>
                        <p className="text-sm text-ink-muted">{p.cargo ?? t('reserva.specialist')}</p>
                      </div>
                      <span
                        aria-hidden
                        className={cn(
                          'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-fast',
                          ativo ? 'border-primary' : 'border-divider',
                        )}
                      >
                        {ativo && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {error && <p className="mt-3 text-sm font-semibold text-status-error">{error}</p>}
          </section>
        </div>
      </div>

      <StickyActionBar stack>
        {/* Mesma largura da coluna do conteúdo. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
          <p className="text-center text-xs text-ink-muted">
            {selectedProf ? t('appCliente.pkgc.finePrint') : t('appCliente.pkgc.pickProf')}
          </p>
          <Button size="lg" className="w-full" disabled={!selectedProf} loading={saving} onClick={confirmar}>
            {t('appCliente.pkgc.confirmBtn')}
          </Button>
        </div>
      </StickyActionBar>
    </div>
  );
}
