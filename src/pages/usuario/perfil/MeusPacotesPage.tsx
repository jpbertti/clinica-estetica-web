import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ChevronRight, Sparkles } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { packagesRepo } from '@/repositories/packages';
import type { PacoteContratadoModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { moeda } from '@/utils/format';
import { pctPagoOnlinePacote, seloPacote } from '@/utils/seloPagamento';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cancelarPacoteDaCliente, erroCancelarPacote } from '@/features/atendimentos/cancelarPacote';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioPacotes = iconeSistema('vazio-pacotes');
const Cartao = iconeSistema('cartao');
const Cancelar = iconeSistema('cancelar');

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

  const confirmCancel = async () => {
    if (!showCancel) return;
    setCancelling(true);
    try {
      await cancelarPacoteDaCliente(t, showCancel.id);
      setShowCancel(null);
      setError(null);
      await refetch();
    } catch (e) {
      setShowCancel(null);
      setError(erroCancelarPacote(t, e));
    } finally {
      setCancelling(false);
    }
  };

  const abrir = (p: PacoteContratadoModel) => {
    if (!p.template) return;
    if (!p.clinicaSlug) {
      setError(t('appCliente.pkg.noClinic'));
      return;
    }
    navigate(`/c/${p.clinicaSlug}/pacote-sessao-selecao`, {
      state: {
        pacote: p.template,
        profissional:
          p.profissional ?? {
            id: p.profissionalId ?? '',
            nomeCompleto: t('comum.profissional'),
            email: '',
            tipo: 'profissional',
          },
        contratoId: p.id,
      },
    });
  };

  // Pacote escolhido para pagar online e ainda em aberto: volta ao pagamento.
  const pagar = (p: PacoteContratadoModel) => {
    if (!p.clinicaSlug) {
      setError(t('appCliente.pkg.noClinic'));
      return;
    }
    const valor = Number(p.valorPago ?? 0);
    navigate(`/c/${p.clinicaSlug}/checkout`, {
      state: {
        bookingData: { serviceName: p.template?.titulo ?? t('appCliente.pkg.defaultTitle'), price: moeda(valor), priceValue: valor },
        contratoId: p.id,
        clinicaId: p.clinicaId ?? undefined,
        successTo: '/meus-pacotes',
      },
    });
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.pkg.title')} />
        <div className="gutter">

        <div className="space-y-4 py-6">
          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}

          {loading ? (
            [0, 1].map((i) => <Skeleton key={i} className="h-44 w-full rounded-2xl" />)
          ) : items.length === 0 ? (
            <EmptyState icon={<VazioPacotes />} title={t('appCliente.pkg.emptyTitle')} description={t('appCliente.pkg.emptyDesc')} />
          ) : (
            items.map((p) => (
              <PackageCard
                key={p.id}
                pacote={p}
                onOpen={() => abrir(p)}
                onCancel={() => setShowCancel(p)}
                onPay={() => pagar(p)}
              />
            ))
          )}
        </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!showCancel}
        variant="danger"
        title={t('appCliente.pkg.cancelTitle')}
        message={t('appCliente.pkg.cancelDesc')}
        cancelLabel={t('appCliente.pkg.no')}
        confirmLabel={t('appCliente.pkg.yesCancel')}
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
  onPay,
}: {
  pacote: PacoteContratadoModel;
  onOpen: () => void;
  onCancel: () => void;
  onPay: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const realizadas = pacote.sessoesRealizadas ?? 0;
  const totais = pacote.sessoesTotais;
  const progresso = totais > 0 ? Math.min(realizadas / totais, 1) : 0;
  const cancelado = pacote.status === 'cancelado';
  const concluido =
    !cancelado && (pacote.status === 'concluido' || pacote.status === 'finalizado' || realizadas >= totais);
  // O selo sai do que o servidor gravou (pago_online), nunca de algo da tela.
  const selo = seloPacote(pacote);
  const SELO = {
    online: { texto: t('appCliente.pkg.paidOnline'), cls: 'bg-primary/10 text-primary', icone: true },
    clinica: { texto: t('appCliente.pkg.paidClinic'), cls: 'bg-primary/10 text-primary', icone: true },
    misto: { texto: t('appCliente.pkg.paidMixed'), cls: 'bg-primary/10 text-primary', icone: true },
    parcial: { texto: t('agendamentoDetalhe.paidPartial', { pct: pctPagoOnlinePacote(pacote) }), cls: 'bg-soft-gold text-accent', icone: false },
    aguardando_online: { texto: t('appCliente.pkg.awaitingOnline'), cls: 'bg-soft-gold text-accent', icone: false },
    pagar_na_clinica: { texto: t('appCliente.pkg.payAtClinic'), cls: 'bg-divider/60 text-ink-muted', icone: false },
  }[selo];
  const img = pacote.template?.imagemUrl;
  const contratadoEm = pacote.criadoEm ?? pacote.dataContratacao;

  const status = cancelado
    ? { texto: t('appCliente.pkg.statusCancelled'), cls: 'bg-status-error-light text-status-error' }
    : concluido
      ? { texto: t('appCliente.pkg.statusDone'), cls: 'bg-status-info-light text-status-info' }
      : { texto: t('appCliente.pkg.statusInUse'), cls: 'bg-status-success-light text-status-success' };

  return (
    <article className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast hover:bg-bg"
      >
        {img ? (
          <img loading="lazy" decoding="async" src={img} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-bright">
            <Sparkles className="h-6 w-6" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-snug text-primary">
            {pacote.template?.titulo ?? t('appCliente.pkg.defaultTitle')}
          </span>
          {contratadoEm && (
            <span className="block text-sm text-ink-muted">
              {t('appCliente.pkg.purchasedOnPrefix')}
              <span className="num">
                {new Date(contratadoEm).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '')}
              </span>
            </span>
          )}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-accent-bright" />
      </button>

      <div className="space-y-3 border-t border-divider px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', status.cls)}>{status.texto}</span>
          {!cancelado && (
            <span className={cn('inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold', SELO.cls)}>
              {SELO.icone && <BadgeCheck className="h-3.5 w-3.5" aria-hidden />}
              {SELO.texto}
            </span>
          )}
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="eyebrow-sm">{t('appCliente.pkg.sessionsDone')}</span>
            <span className="num text-sm font-semibold text-ink">
              {t('appCliente.pkg.progress', { feitas: realizadas, total: totais })}
            </span>
          </div>
          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-divider"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={totais}
            aria-valuenow={realizadas}
            aria-label={t('appCliente.pkg.sessionsDone')}
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-base" style={{ width: `${progresso * 100}%` }} />
          </div>
        </div>
      </div>

      {selo === 'aguardando_online' && !cancelado && (
        <div className="border-t border-divider">
          <button
            type="button"
            onClick={onPay}
            className="inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
          >
            <Cartao />
            {t('appCliente.pkg.payNow')}
          </button>
        </div>
      )}

      {realizadas === 0 && !cancelado && (
        <div className="border-t border-divider">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-semibold text-status-error transition-colors hover:bg-status-error-light"
          >
            <Cancelar />
            {t('appCliente.pkg.cancelTitle')}
          </button>
        </div>
      )}
    </article>
  );
}
