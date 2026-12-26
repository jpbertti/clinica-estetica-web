import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ChevronRight, Building, HandCoins, Smartphone } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { caixaRepo, calcSaldoEsperado, type CaixaDetailedStats } from '@/repositories/caixa';
import { useAuth } from '@/stores/auth';
import type { CaixaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Loading } from '@/components/common/Loading';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { moeda, dataHoraBR, horaBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { humanizeError } from '@/lib/errors';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { errosSangria } from '@/utils/validacao';
import type { ContaCaixa } from '@/repositories/caixa';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

const Dinheiro = iconeSistema('dinheiro');
const Cartao = iconeSistema('cartao');
const Entrada = iconeSistema('entrada');
const Saida = iconeSistema('saida');
const Sangria = iconeSistema('sangria');
const CaixaFechado = iconeSistema('caixa-fechado');
const CaixaAberto = iconeSistema('caixa-aberto');
const Historico = iconeSistema('historico');
const VazioMovimentos = iconeSistema('vazio-movimentos');
const CaixaRegistradora = iconeSistema('caixa-registradora');

/** Ícone do topo do modal de detalhe: entradas, saídas e sangrias têm o seu. */
const ICONE_DETALHE: Partial<Record<DetailKind['kind'], React.ReactNode>> = {
  entradas: <Entrada />,
  saidas: <Saida />,
  sangrias: <Sangria />,
};

const FORMA_KEY: Record<string, string> = {
  dinheiro: 'formaPagamento.dinheiro',
  pix: 'formaPagamento.pix',
  cartao_credito: 'formaPagamento.cartao_credito',
  cartao_debito: 'formaPagamento.cartao_debito',
  transferencia: 'formaPagamento.transferencia',
  convenio: 'formaPagamento.convenio',
  outro: 'formaPagamento.outro',
};
const formaLabel = (t: (k: string) => string, f: string) => (FORMA_KEY[f] ? t(FORMA_KEY[f]) : f);

/** Ícone visual por forma de pagamento. O Pix usa o logo oficial (SVG). */
function FormaIcon({ forma, className = 'h-4 w-4' }: { forma: string; className?: string }) {
  if (forma === 'pix') {
    return <PixIcon className={className} />;
  }
  if (forma === 'dinheiro') return <Dinheiro className={className} />;
  if (forma === 'cartao_credito' || forma === 'cartao_debito') return <Cartao className={className} />;
  if (forma === 'transferencia') return <Building className={className} />;
  if (forma === 'convenio') return <HandCoins className={className} />;
  return <Smartphone className={className} />;
}

interface TxRow {
  id: string;
  titulo: string;
  subtitulo?: string;
  valor: number;
  meio?: string | null;
  quando?: string | null;
  /** Quando true, exibe o valor em vermelho (saída). */
  saida?: boolean;
}

/** Normaliza uma conta para o formato exibido nos modais. */
function rowFromConta(c: ContaCaixa, saida = false): TxRow {
  return {
    id: String(c.id),
    titulo: c.titulo ?? (saida ? 'Saída' : 'Entrada'),
    subtitulo: c.cliente?.nome_completo ?? c.descricao ?? undefined,
    valor: Number(c.valor ?? 0),
    meio: c.forma_pagamento ?? null,
    quando: c.data_pagamento ?? c.criado_em ?? null,
    saida,
  };
}

export default function AdminCaixaPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { userId, clinicaAtivaId } = useAuth();
  const t = useT();
  const profBack = useProfBack();
  const [openModal, setOpenModal] = useState<'open' | 'close' | 'sangria' | null>(null);

  const { data, isLoading: loading, refetch } = useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: ['admin', 'caixa', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const c = await caixaRepo.current(clinicaAtivaId as string);
      const s = c ? await caixaRepo.getDetailedStats(c.id) : null;
      return { caixa: c, stats: s };
    },
  });
  const caixa = data?.caixa ?? null;
  const stats = data?.stats ?? null;
  const load = async () => { await refetch(); };

  const saldoEsperado = calcSaldoEsperado(caixa?.saldoInicial, stats);

  const goHistory = () => navigate(`${base}/caixa/historico`);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('navegacao.caixa')}
        actions={
          <>
            {/* Celular: só ícone */}
            <button type="button" onClick={goHistory} className="icon-btn sm:hidden" aria-label={t('caixa.history')} title={t('caixa.history')}>
              <Historico />
            </button>
            <Button variant="outline" leftIcon={<Historico />} onClick={goHistory} className="hidden sm:inline-flex">
              {t('caixa.history')}
            </Button>
          </>
        }
      />

      {loading ? (
        <Loading variant="destaque" />
      ) : !caixa ? (
        <ClosedState onOpen={() => setOpenModal('open')} onHistory={goHistory} />
      ) : (
        <OpenState
          caixa={caixa}
          stats={stats}
          saldoEsperado={saldoEsperado}
          onSangria={() => setOpenModal('sangria')}
          onDesfazerSangria={async (contaId) => {
            try {
              await caixaRepo.desfazerSangria(contaId);
              toast.success(t('caixa.sangriaDesfeita'));
              await load();
            } catch (e) {
              toast.error(humanizeError(e, t('caixa.sangriaDesfazerErro')));
            }
          }}
          onClose={() => setOpenModal('close')}
        />
      )}

      <OpenCaixaModal
        open={openModal === 'open'}
        onClose={() => setOpenModal(null)}
        onConfirm={async (saldo) => {
          if (!userId || !clinicaAtivaId) return;
          try {
            await caixaRepo.open(clinicaAtivaId, saldo, userId);
            toast.success(t('caixa.cashOpened'));
            setOpenModal(null);
            await load();
          } catch (e) {
            toast.error(humanizeError(e, t('caixa.openError')));
          }
        }}
      />

      <SangriaModal
        open={openModal === 'sangria'}
        saldoEsperado={saldoEsperado}
        onClose={() => setOpenModal(null)}
        onConfirm={async (input) => {
          if (!userId || !caixa || !clinicaAtivaId) return;
          try {
            await caixaRepo.registrarSangria({
              clinicaId: clinicaAtivaId,
              caixaId: caixa.id,
              valor: input.valor,
              motivo: input.motivo,
              meio: input.meio,
              usuarioId: userId,
            });
            toast.success(t('caixa.sangriaDone'));
            setOpenModal(null);
            await load();
          } catch (e) {
            toast.error(humanizeError(e, t('caixa.sangriaError')));
          }
        }}
      />

      <CloseCaixaModal
        open={openModal === 'close'}
        saldoEsperado={saldoEsperado}
        onClose={() => setOpenModal(null)}
        onConfirm={async (saldoReal, obs) => {
          if (!caixa) return;
          try {
            await caixaRepo.close(caixa.id, saldoReal, obs);
            toast.success(t('caixa.cashClosed'));
            setOpenModal(null);
            await load();
          } catch (e) {
            toast.error(humanizeError(e, t('caixa.closeError')));
          }
        }}
      />
    </div>
  );
}

function ClosedState({ onOpen, onHistory }: { onOpen: () => void; onHistory: () => void }) {
  const t = useT();
  return (
    <EmptyState
      icon={<CaixaFechado />}
      title={t('caixa.closedTitle')}
      description={t('caixa.closedDesc')}
      action={
        <div className="flex flex-col items-center gap-2">
          <Button leftIcon={<CaixaAberto />} onClick={onOpen}>
            {t('caixa.openToday')}
          </Button>
          <Button variant="text" leftIcon={<Historico />} onClick={onHistory}>
            {t('caixa.accessPrevious')}
          </Button>
        </div>
      }
    />
  );
}

type DetailKind =
  | { kind: 'entradas' }
  | { kind: 'saidas' }
  | { kind: 'sangrias' }
  | { kind: 'movimentacoes' }
  | { kind: 'forma'; forma: string };

function OpenState({
  caixa,
  stats,
  saldoEsperado,
  onSangria,
  onDesfazerSangria,
  onClose,
}: {
  caixa: CaixaModel;
  stats: CaixaDetailedStats | null;
  saldoEsperado: number;
  onSangria: () => void;
  onDesfazerSangria: (contaId: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const [detail, setDetail] = useState<DetailKind | null>(null);

  /** Lista plana de transações conforme o card clicado. */
  const detailRows = useMemo<TxRow[]>(() => {
    if (!detail || !stats) return [];
    if (detail.kind === 'entradas') {
      return [
        ...stats.entradasAgendamentos.map((c) => rowFromConta(c, false)),
        ...stats.entradasOutras.map((c) => rowFromConta(c, false)),
      ];
    }
    if (detail.kind === 'saidas') {
      return stats.saidasDetalhes.map((c) => rowFromConta(c, true));
    }
    if (detail.kind === 'sangrias') {
      return stats.sangriasDetalhes.map((c) => rowFromConta(c, true));
    }
    if (detail.kind === 'movimentacoes') {
      return [
        ...stats.entradasAgendamentos.map((c) => rowFromConta(c, false)),
        ...stats.entradasOutras.map((c) => rowFromConta(c, false)),
        ...stats.saidasDetalhes.map((c) => rowFromConta(c, true)),
        ...stats.sangriasDetalhes.map((c) => rowFromConta(c, true)),
      ];
    }
    if (detail.kind === 'forma') {
      const bucket = stats.porMeioPagamento[detail.forma];
      if (!bucket) return [];
      return bucket.transacoes.map((t) => rowFromConta(t, false));
    }
    return [];
  }, [detail, stats]);

  const detailTitle = (() => {
    if (!detail) return '';
    if (detail.kind === 'forma') return `${t('caixa.movimentacoes')} – ${formaLabel(t, detail.forma)}`;
    return {
      entradas: t('caixa.entradas'),
      saidas: t('caixa.saidas'),
      sangrias: t('caixa.sangrias'),
      movimentacoes: t('caixa.allTransactions'),
    }[detail.kind];
  })();

  const desfazer = async (r: TxRow) => {
    const ok = await confirmar({
      title: t('caixa.sangriaDesfazerTitulo'),
      message: t('caixa.sangriaDesfazerMsg', { valor: moeda(r.valor) }),
      confirmLabel: t('caixa.sangriaDesfazer'),
      cancelLabel: t('comum.voltar'),
      variant: 'danger',
    });
    if (ok) await onDesfazerSangria(r.id);
  };

  const formas = stats ? Object.entries(stats.porMeioPagamento).filter(([, v]) => v.valorTotal > 0 || v.transacoes.length > 0) : [];
  const nMov = stats?.numMovimentacoes ?? 0;

  return (
    <div className="flex flex-col gap-8">
      {/* Saldo + ações do caixa, tudo na primeira tela */}
      <div className="flex flex-col gap-3">
        <div className="surface-dark concentric p-5 shadow-card">
          <p className="text-sm font-medium text-accent-bright">{t('caixa.expectedBalance')}</p>
          <p className="num text-4xl font-bold text-white">{moeda(saldoEsperado)}</p>
          <p className="mt-2 text-sm text-white/75">
            {t('caixa.initialBalance')} <span className="num">{moeda(caixa.saldoInicial)}</span>
            {' · '}
            {t('caixa.openedAtShort')} <span className="num">{horaBR(caixa.abertoEm)}</span>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" leftIcon={<Sangria />} onClick={onSangria}>
            {t('caixa.sangriaShort')}
          </Button>
          <Button variant="danger" leftIcon={<CaixaFechado />} onClick={onClose}>
            {t('caixa.closeCash')}
          </Button>
        </div>
      </div>

      <section>
        <p className="eyebrow">{nMov === 0 ? t('caixa.movNone') : nMov === 1 ? t('caixa.movOne') : t('caixa.movMany', { n: nMov })}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('caixa.flowTitle')}</h2>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <FlowRow
            label={t('caixa.entradas')}
            value={moeda(stats?.totalEntradas ?? 0)}
            icon={<Entrada />}
            tone="success"
            onClick={() => setDetail({ kind: 'entradas' })}
          />
          <FlowRow
            label={t('caixa.saidas')}
            value={`− ${moeda(stats?.totalApenasSaidas ?? 0)}`}
            icon={<Saida />}
            tone="error"
            onClick={() => setDetail({ kind: 'saidas' })}
          />
          <FlowRow
            label={t('caixa.sangrias')}
            value={`− ${moeda(stats?.totalSangrias ?? 0)}`}
            icon={<Sangria />}
            tone="warning"
            onClick={() => setDetail({ kind: 'sangrias' })}
          />
        </ul>
        {nMov > 0 && (
          <Button variant="text" className="mt-2" onClick={() => setDetail({ kind: 'movimentacoes' })}>
            {t('caixa.allTransactions')}
          </Button>
        )}
      </section>

      <section>
        <p className="eyebrow">{t('caixa.received')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('relatorioDetalhe.byPayment')}</h2>
        {formas.length > 0 ? (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {formas.map(([forma, info]) => (
              <li key={forma}>
                <button
                  type="button"
                  onClick={() => setDetail({ kind: 'forma', forma })}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary">
                    <FormaIcon forma={forma} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-primary">{formaLabel(t, forma)}</p>
                    <p className="text-sm text-ink-muted">
                      <span className="num">{info.transacoes.length}</span>{' '}
                      {info.transacoes.length === 1 ? t('caixa.transaction1') : t('caixa.transactionN')}
                    </p>
                  </div>
                  <p className="num text-base font-semibold text-ink">{moeda(info.valorTotal)}</p>
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState variant="compact" icon={<VazioMovimentos />} title={t('caixa.noTransactions')} />
        )}
      </section>

      <DetailModal
        open={!!detail}
        title={detailTitle}
        icon={detail ? ICONE_DETALHE[detail.kind] : undefined}
        rows={detailRows}
        onDesfazer={detail?.kind === 'sangrias' ? desfazer : undefined}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}

function DetailModal({
  open,
  title,
  icon,
  rows,
  onDesfazer,
  onClose,
}: {
  open: boolean;
  title: string;
  /** Sem ícone próprio (todas as movimentações, por forma), fica a carteira. */
  icon?: React.ReactNode;
  rows: TxRow[];
  /** Só na lista de sangrias: tira a retirada registrada por engano. */
  onDesfazer?: (r: TxRow) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const total = rows.reduce((acc, r) => acc + (r.saida ? -r.valor : r.valor), 0);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      icon={icon ?? <CaixaRegistradora />}
      size="lg"
      disableBackdropClose
      footer={
        <div className="flex items-center justify-between">
          <p className="text-xs text-ink-muted">
            {rows.length} {rows.length === 1 ? t('caixa.item1') : t('caixa.itemN')}
          </p>
          <p className="num text-lg font-bold text-ink">{moeda(total)}</p>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={<VazioMovimentos />} title={t('caixa.noMovements')} />
      ) : (
        <ul className="divide-y divide-divider">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span
                className={cn(
                  'grid h-10 w-10 shrink-0 place-items-center rounded-md',
                  r.saida ? 'bg-status-error-light text-status-error' : 'bg-soft-green text-primary'
                )}
              >
                <FormaIcon forma={r.meio ?? 'outro'} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-base font-semibold text-primary">{r.titulo}</p>
                {r.subtitulo && (
                  <p className="truncate text-sm text-ink-muted">{r.subtitulo}</p>
                )}
                <p className="text-sm text-ink-muted">
                  {r.meio ? formaLabel(t, r.meio) : t('comum.naoInformado')}
                  {r.quando ? ` · ${dataHoraBR(r.quando)}` : ''}
                </p>
                {onDesfazer && (
                  <button type="button" onClick={() => void onDesfazer(r)} className="link-action min-h-10 text-sm">
                    {t('caixa.sangriaDesfazer')}
                  </button>
                )}
              </div>
              <p
                className={cn(
                  'num whitespace-nowrap text-base font-semibold',
                  r.saida ? 'text-status-error' : 'text-ink'
                )}
              >
                {r.saida ? '-' : ''}
                {moeda(r.valor)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function FlowRow({
  label,
  value,
  icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone: 'success' | 'error' | 'warning';
  onClick: () => void;
}) {
  const TONE = {
    success: 'bg-status-success-light text-status-success',
    error: 'bg-status-error-light text-status-error',
    warning: 'bg-status-warning-light text-status-warning',
  } as const;
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
      >
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', TONE[tone])}>{icon}</span>
        <p className="flex-1 text-base font-semibold text-primary">{label}</p>
        <p className="num text-base font-semibold text-ink">{value}</p>
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
      </button>
    </li>
  );
}

function OpenCaixaModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (saldo: number) => Promise<void>;
}) {
  const t = useT();
  const [saldoCents, setSaldoCents] = useState(0);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setSaldoCents(0);
      setSaving(false);
    }
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('caixa.openTitle')}
      icon={<CaixaAberto />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel"
            onClick={onClose}
            disabled={saving}
          >
            {t('comum.cancelar')}
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await onConfirm(saldoCents / 100);
              setSaving(false);
            }}
          >
            {t('caixa.openBtn')}
          </Button>
        </div>
      }
    >
      <MoneyInput
        label={t('caixa.initialCash')}
        value={saldoCents / 100}
        onChange={(v) => setSaldoCents(Math.round((v ?? 0) * 100))}
        hint={t('caixa.initialCashHint')}
      />
    </Modal>
  );
}

function SangriaModal({
  open,
  saldoEsperado,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** Dinheiro que deveria estar na gaveta. */
  saldoEsperado: number;
  onClose: () => void;
  onConfirm: (input: { valor: number; motivo: string; meio: string }) => Promise<void>;
}) {
  const t = useT();
  const [valorCents, setValorCents] = useState(0);
  const [motivo, setMotivo] = useState('');
  const [meio, setMeio] = useState('dinheiro');
  const [saving, setSaving] = useState(false);
  const [erros, setErros] = useState<{ valor?: string; motivo?: string }>({});
  const valor = valorCents / 100;
  useEffect(() => {
    if (open) {
      setValorCents(0);
      setMotivo('');
      setMeio('dinheiro');
      setSaving(false);
      setErros({});
    }
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('caixa.sangriaTitle')}
      icon={<Sangria />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onClose} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              const novos = errosSangria({ valor, motivo });
              setErros(novos);
              if (Object.keys(novos).length) return focarPrimeiroErro();
              // Mais do que o sistema espera na gaveta: pode ser erro de digitação (T-67).
              if (meio === 'dinheiro' && valor > saldoEsperado + 0.004) {
                const ok = await confirmar({
                  title: t('caixa.sangriaMaiorTitulo'),
                  message: t('caixa.sangriaMaiorMsg', { valor: moeda(valor), esperado: moeda(saldoEsperado) }),
                  confirmLabel: t('caixa.sangriaMaiorConfirmar'),
                  cancelLabel: t('comum.voltar'),
                  variant: 'danger',
                });
                if (!ok) return;
              }
              setSaving(true);
              try {
                await onConfirm({ valor, motivo: motivo.trim(), meio });
              } finally {
                setSaving(false);
              }
            }}
          >
            {t('caixa.register')}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <MoneyInput
          label={t('comum.valor')}
          value={valorCents / 100}
          onChange={(v) => {
            setValorCents(Math.round((v ?? 0) * 100));
            setErros((x) => ({ ...x, valor: undefined }));
          }}
          error={erros.valor ? t(erros.valor) : undefined}
        />
        <Input
          label={t('caixa.reason')}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            setErros((x) => ({ ...x, motivo: undefined }));
          }}
          placeholder={t('caixa.reasonPlaceholder')}
          error={erros.motivo ? t(erros.motivo) : undefined}
        />
        <div>
          <label className="label">{t('caixa.meio')}</label>
          <select value={meio} onChange={(e) => setMeio(e.target.value)} className="input-field">
            <option value="dinheiro">{t('formaPagamento.dinheiro')}</option>
            <option value="pix">{t('formaPagamento.pix')}</option>
          </select>
        </div>
      </div>
    </Modal>
  );
}

function CloseCaixaModal({
  open,
  saldoEsperado,
  onClose,
  onConfirm,
}: {
  open: boolean;
  saldoEsperado: number;
  onClose: () => void;
  onConfirm: (saldoReal: number, obs?: string) => Promise<void>;
}) {
  const t = useT();
  // Abre vazio: o esperado no campo convidava a confirmar sem contar (T-32).
  const [saldoReal, setSaldoReal] = useState<number | null>(null);
  const [gavetaVazia, setGavetaVazia] = useState(false);
  const [erro, setErro] = useState(false);
  const [obs, setObs] = useState('');
  const [saving, setSaving] = useState(false);
  // Só ao abrir: uma venda em outra aba muda o esperado, não o que foi digitado.
  useEffect(() => {
    if (open) {
      setSaldoReal(null);
      setGavetaVazia(false);
      setErro(false);
      setObs('');
      setSaving(false);
    }
  }, [open]);

  const contado = saldoReal ?? (gavetaVazia ? 0 : null);
  const diff = contado == null ? 0 : contado - saldoEsperado;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('caixa.closeTitle')}
      icon={<CaixaFechado />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onClose} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button
            variant="danger"
            loading={saving}
            onClick={async () => {
              if (contado == null) {
                setErro(true);
                return focarPrimeiroErro();
              }
              setSaving(true);
              await onConfirm(contado, obs.trim() || undefined);
              setSaving(false);
            }}
          >
            {t('caixa.confirmClose')}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg bg-soft-green p-3">
          <p className="text-xs text-primary/70">{t('caixa.expectedBalance')}</p>
          <p className="num text-2xl font-bold text-primary">{moeda(saldoEsperado)}</p>
        </div>
        <MoneyInput
          label={t('caixa.countedFinal')}
          value={saldoReal}
          onChange={(v) => {
            setSaldoReal(v);
            setGavetaVazia(false);
            setErro(false);
          }}
          error={erro ? t('caixa.countRequired') : undefined}
        />
        {saldoReal == null && (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={gavetaVazia}
              onChange={(e) => {
                setGavetaVazia(e.target.checked);
                setErro(false);
              }}
              className="h-4 w-4 accent-primary"
            />
            {t('caixa.emptyDrawer')}
          </label>
        )}
        {Math.abs(diff) > 0.01 && (
          <p
            className={cn(
              'rounded-lg p-2 text-xs',
              diff >= 0 ? 'bg-status-success-light text-status-success' : 'bg-status-error-light text-status-error'
            )}
          >
            {t('caixa.difference')}: {moeda(diff)} {diff >= 0 ? t('caixa.surplus') : t('caixa.shortage')}
          </p>
        )}
        <div>
          <label className="label">{t('caixa.obsOptional')}</label>
          <textarea
            aria-label={t('caixa.obsOptional')}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            rows={3}
            className="input-field resize-none"
            placeholder={t('caixa.obsPlaceholder')}
          />
        </div>
      </div>
    </Modal>
  );
}
