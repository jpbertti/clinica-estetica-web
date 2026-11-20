import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange, Package } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { packagesRepo } from '@/repositories/packages';
import type { PacoteContratadoModel } from '@/types/models';
import { useT } from '@/i18n';
import { Loading } from '@/components/common/Loading';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { COLOR_ACCENT, COLOR_ERROR, COLOR_ERROR_LIGHT, COLOR_PRIMARY, COLOR_SOFT_GREEN, COLOR_WHITE } from '@/theme/tokens';

const EMPTY: PacoteContratadoModel[] = [];


export default function MeusPacotesPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const [showCancel, setShowCancel] = useState<PacoteContratadoModel | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: items = EMPTY, isLoading: loading, refetch } = useQuery({
    queryKey: ['cliente', 'pacotes', userId],
    enabled: !!userId,
    queryFn: () => packagesRepo.listContractedByClient(userId as string),
  });
  const load = async () => { await refetch(); };

  const confirmCancel = async () => {
    if (!showCancel) return;
    setCancelling(true);
    try {
      await packagesRepo.cancelContract(showCancel.id);
      setShowCancel(null);
      await load();
    } catch (e: any) {
      setError(e?.message ?? t('cli.pkg.cancelError'));
    } finally {
      setCancelling(false);
    }
  };

  const formatDate = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.pkg.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {error && (
            <p className="mb-3 text-sm font-semibold text-status-error">{error}</p>
          )}

          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<Package />} title={t('cli.pkg.emptyTitle')} description={t('cli.pkg.emptyDesc')} />
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
              {items.map((p) => (
                <PackageCard
                  key={p.id}
                  pacote={p}
                  onOpen={() => {
                    if (!p.template) return;
                    if (!p.clinicaSlug) {
                      setError(t('cli.pkg.noClinic'));
                      return;
                    }
                    navigate(`/c/${p.clinicaSlug}/pacote-sessao-selecao`, {
                      state: {
                        pacote: p.template,
                        profissional:
                          p.profissional ?? {
                            id: p.profissionalId ?? '',
                            nomeCompleto: t('common.profissional'),
                            email: '',
                            tipo: 'profissional',
                          },
                        contratoId: p.id,
                      },
                    });
                  }}
                  onCancel={() => setShowCancel(p)}
                  formatDate={formatDate}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!showCancel}
        variant="danger"
        title={t('cli.pkg.cancelTitle')}
        message={t('cli.pkg.cancelDesc')}
        cancelLabel={t('cli.pkg.no')}
        confirmLabel={t('cli.pkg.yesCancel')}
        loading={cancelling}
        onConfirm={confirmCancel}
        onCancel={() => setShowCancel(null)}
      />
    </div>
  );
}

function PackageCard({
  pacote,
  onOpen,
  onCancel,
  formatDate,
}: {
  pacote: PacoteContratadoModel;
  onOpen: () => void;
  onCancel: () => void;
  formatDate: (iso?: string | null) => string;
}) {
  const t = useT();
  const realizadas = pacote.sessoesRealizadas ?? 0;
  const totais = pacote.sessoesTotais;
  const progresso = totais > 0 ? Math.min(realizadas / totais, 1) : 0;
  const cancelado = pacote.status === 'cancelado';
  const concluido =
    !cancelado &&
    (pacote.status === 'concluido' || pacote.status === 'finalizado' || realizadas >= totais);
  const pago = !!pacote.pago || !!pacote.caixaId;

  // Cor/rótulo do badge de status do contrato.
  const statusLabel = cancelado ? t('cli.pkg.statusCancelled') : concluido ? t('cli.pkg.statusDone') : t('cli.pkg.statusInUse');
  const statusBg = cancelado
    ? `${COLOR_ERROR}33`
    : concluido
      ? `${COLOR_SOFT_GREEN}33`
      : `${COLOR_ACCENT}33`;
  const statusBorder = cancelado ? COLOR_ERROR : concluido ? COLOR_SOFT_GREEN : COLOR_ACCENT;
  const statusColor = cancelado ? COLOR_ERROR_LIGHT : concluido ? COLOR_SOFT_GREEN : COLOR_WHITE;

  return (
    <div
      className="overflow-hidden rounded-[24px] bg-white shadow-elev"
    >
      {/* Header gradient */}
      <div
        className="p-5"
        style={{
          background: `linear-gradient(135deg, ${COLOR_PRIMARY}, ${COLOR_PRIMARY}CC)`,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="flex-1 font-display text-xl font-bold leading-tight text-white">
            {pacote.template?.titulo ?? t('cli.pkg.defaultTitle')}
          </h3>
          <div className="flex flex-col items-end gap-1">
            <span
              className="rounded-[10px] px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: statusBg,
                border: `1px solid ${statusBorder}`,
                color: statusColor,
              }}
            >
              {statusLabel}
            </span>
            <span
              className="text-xs font-bold"
              style={{
                color: pago ? `${COLOR_WHITE}B2` : `${COLOR_ERROR_LIGHT}E6`,
              }}
            >
              {pago ? t('cli.pkg.paid') : t('cli.pkg.unpaid')}
            </span>
          </div>
        </div>
        <p
          className="mt-2 text-sm leading-snug text-white/80" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
        >
          {pacote.template?.descricao ?? t('cli.pkg.defaultDesc')}
        </p>
      </div>

      {/* Body */}
      <div className="p-5">
        <div className="flex items-center justify-between">
          <span
            className="text-sm font-medium text-black/40"
          >
            {t('cli.pkg.sessionsDone')}
          </span>
          <span
            className="text-base font-bold text-primary"
          >
            {realizadas} / {totais}
          </span>
        </div>

        <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-divider">
          <div
            className="h-full rounded-full transition-all bg-accent" style={{ width: `${progresso * 100}%`, boxShadow: `0 2px 4px ${COLOR_ACCENT}4D` }}
          />
        </div>

        <div className="mt-5 flex items-center gap-2">
          <CalendarRange className="h-4 w-4 text-accent-bright" />
          <span className="text-xs text-ink-light">
            {t('cli.pkg.purchasedOnPrefix')}{formatDate(pacote.criadoEm ?? pacote.dataContratacao)}
          </span>
        </div>

        <button
          onClick={onOpen}
          className="inline-flex items-center justify-center mt-5 w-full rounded-xl h-12 text-base font-semibold text-white bg-primary"
        >
          {t('cli.pkg.view')}
        </button>

        {realizadas === 0 && pacote.status !== 'cancelado' && (
          <button
            onClick={onCancel}
            className="mt-3 w-full py-2 text-sm font-bold text-status-error"
          >
            {t('cli.pkg.cancelTitle')}
          </button>
        )}
      </div>
    </div>
  );
}
