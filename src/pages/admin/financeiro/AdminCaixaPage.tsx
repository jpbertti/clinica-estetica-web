import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  Building,
  CreditCard,
  HandCoins,
  History,
  Lock,
  LockOpen,
  Smartphone,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { caixaRepo, type CaixaDetailedStats } from '@/repositories/caixa';
import { useAuth } from '@/stores/auth';
import type { CaixaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Loading } from '@/components/common/Loading';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { currency, currencyInputToCents, currencyMaskFromCents, dateTimeBR } from '@/utils/format';
import { cn } from '@/lib/cn';

const FORMA_LABELS: Record<string, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_credito: 'Cartão de Crédito',
  cartao_debito: 'Cartão de Débito',
  transferencia: 'Transferência',
  convenio: 'Convênio',
  outro: 'Outro',
};

/** Ícone visual por forma de pagamento. O Pix usa o glyph oficial via FontAwesome. */
function FormaIcon({ forma, className = 'h-4 w-4' }: { forma: string; className?: string }) {
  if (forma === 'pix') {
    return <i className={cn('fa-brands fa-pix', className === 'h-4 w-4' ? 'text-base' : className)} aria-hidden />;
  }
  if (forma === 'dinheiro') return <Banknote className={className} />;
  if (forma === 'cartao_credito' || forma === 'cartao_debito') return <CreditCard className={className} />;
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

/** Normaliza um agendamento ou conta para o formato exibido nos modais. */
function rowFromAgendamento(ag: any): TxRow {
  return {
    id: String(ag.id),
    titulo: ag.servicos?.nome ?? 'Atendimento',
    subtitulo: ag.cliente?.nome_completo ?? undefined,
    valor: Number(ag.valor_total ?? 0),
    meio: ag.forma_pagamento ?? null,
    quando: ag.data_pagamento ?? ag.data_hora ?? null,
  };
}
function rowFromConta(c: any, saida = false): TxRow {
  return {
    id: String(c.id),
    titulo: c.titulo ?? (saida ? 'Saída' : 'Entrada'),
    subtitulo: c.descricao ?? c.cliente?.nome_completo ?? undefined,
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
  const [caixa, setCaixa] = useState<CaixaModel | null>(null);
  const [stats, setStats] = useState<CaixaDetailedStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState<'open' | 'close' | 'sangria' | null>(null);

  const load = async () => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const c = await caixaRepo.current(clinicaAtivaId);
      setCaixa(c);
      if (c) {
        const s = await caixaRepo.getDetailedStats(c.id);
        setStats(s);
      } else {
        setStats(null);
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar caixa.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaAtivaId]);

  const saldoEsperado =
    (caixa?.saldoInicial ?? 0) +
    (stats?.totalEntradas ?? 0) -
    (stats?.totalSaidas ?? 0);

  return (
    <div>
      <PageHeader
        title="Caixa"
        subtitle={caixa ? 'Caixa aberto' : 'Nenhum caixa aberto'}
        actions={
          <Button
            variant="text"
            leftIcon={<History className="h-4 w-4" />}
            onClick={() => navigate(`${base}/caixa/historico`)}
          >
            Histórico
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : !caixa ? (
        <ClosedState onOpen={() => setOpenModal('open')} onHistory={() => navigate(`${base}/caixa/historico`)} />
      ) : (
        <OpenState
          caixa={caixa}
          stats={stats}
          saldoEsperado={saldoEsperado}
          onSangria={() => setOpenModal('sangria')}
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
            toast.success('Caixa aberto.');
            setOpenModal(null);
            await load();
          } catch (e: any) {
            toast.error(e?.message ?? 'Erro ao abrir caixa.');
          }
        }}
      />

      <SangriaModal
        open={openModal === 'sangria'}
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
            toast.success('Sangria registrada.');
            setOpenModal(null);
            await load();
          } catch (e: any) {
            toast.error(e?.message ?? 'Erro ao registrar sangria.');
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
            toast.success('Caixa fechado.');
            setOpenModal(null);
            await load();
          } catch (e: any) {
            toast.error(e?.message ?? 'Erro ao fechar caixa.');
          }
        }}
      />
    </div>
  );
}

function ClosedState({ onOpen, onHistory }: { onOpen: () => void; onHistory: () => void }) {
  return (
    <Card className="flex flex-col items-center py-12 text-center">
      <div className="rounded-full bg-bg p-4">
        <Lock className="h-10 w-10 text-ink-muted" />
      </div>
      <h2 className="mt-4 font-display text-2xl font-bold text-primary">O caixa está fechado</h2>
      <p className="mt-2 max-w-sm text-sm text-ink-muted">
        Abra o caixa do dia para registrar pagamentos de agendamentos e vendas de produtos.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button leftIcon={<LockOpen className="h-4 w-4" />} onClick={onOpen}>
          Abrir caixa hoje
        </Button>
        <Button variant="outline" leftIcon={<History className="h-4 w-4" />} onClick={onHistory}>
          Acessar caixas anteriores
        </Button>
      </div>
    </Card>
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
  onClose,
}: {
  caixa: CaixaModel;
  stats: CaixaDetailedStats | null;
  saldoEsperado: number;
  onSangria: () => void;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<DetailKind | null>(null);

  /** Lista plana de transações conforme o card clicado. */
  const detailRows = useMemo<TxRow[]>(() => {
    if (!detail || !stats) return [];
    if (detail.kind === 'entradas') {
      return [
        ...stats.entradasAgendamentos.map(rowFromAgendamento),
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
        ...stats.entradasAgendamentos.map(rowFromAgendamento),
        ...stats.entradasOutras.map((c) => rowFromConta(c, false)),
        ...stats.saidasDetalhes.map((c) => rowFromConta(c, true)),
        ...stats.sangriasDetalhes.map((c) => rowFromConta(c, true)),
      ];
    }
    if (detail.kind === 'forma') {
      const bucket = stats.porMeioPagamento[detail.forma];
      if (!bucket) return [];
      return bucket.transacoes.map((t) =>
        t._origem === 'agendamento' ? rowFromAgendamento(t) : rowFromConta(t, false)
      );
    }
    return [];
  }, [detail, stats]);

  const detailTitle = (() => {
    if (!detail) return '';
    if (detail.kind === 'forma') return `Movimentações – ${FORMA_LABELS[detail.forma] ?? detail.forma}`;
    return {
      entradas: 'Entradas',
      saidas: 'Saídas',
      sangrias: 'Sangrias',
      movimentacoes: 'Todas as movimentações',
    }[detail.kind];
  })();

  return (
    <div className="space-y-6">
      <Card className="bg-primary text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-accent">Saldo esperado</p>
            <p className="font-display text-4xl font-bold text-white">{currency(saldoEsperado)}</p>
            <p className="mt-1 text-xs text-white/70">
              Aberto em {dateTimeBR(caixa.abertoEm)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-widest text-accent">Saldo inicial</p>
            <p className="font-display text-xl font-bold text-white">{currency(caixa.saldoInicial)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard
          label="Entradas"
          value={currency(stats?.totalEntradas ?? 0)}
          icon={<ArrowDownCircle className="h-5 w-5" />}
          tone="success"
          onClick={() => setDetail({ kind: 'entradas' })}
        />
        <MetricCard
          label="Saídas"
          value={currency(stats?.totalApenasSaidas ?? 0)}
          icon={<ArrowUpCircle className="h-5 w-5" />}
          tone="error"
          onClick={() => setDetail({ kind: 'saidas' })}
        />
        <MetricCard
          label="Sangrias"
          value={currency(stats?.totalSangrias ?? 0)}
          icon={<TrendingDown className="h-5 w-5" />}
          tone="warning"
          onClick={() => setDetail({ kind: 'sangrias' })}
        />
        <MetricCard
          label="Movimentações"
          value={String(stats?.numMovimentacoes ?? 0)}
          icon={<Wallet className="h-5 w-5" />}
          onClick={() => setDetail({ kind: 'movimentacoes' })}
        />
      </div>

      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">Por forma de pagamento</h3>
        {stats && Object.entries(stats.porMeioPagamento).some(([, v]) => v.valorTotal > 0) ? (
          <ul className="divide-y divide-divider">
            {Object.entries(stats.porMeioPagamento).map(([forma, info]) => {
              if (info.valorTotal === 0 && info.transacoes.length === 0) return null;
              return (
                <li key={forma}>
                  <button
                    type="button"
                    onClick={() => setDetail({ kind: 'forma', forma })}
                    className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-bg/60"
                  >
                    <span className="rounded-md bg-soft-green p-2 text-primary">
                      <FormaIcon forma={forma} />
                    </span>
                    <div className="flex-1">
                      <p className="font-semibold text-primary">{FORMA_LABELS[forma] ?? forma}</p>
                      <p className="text-xs text-ink-muted">
                        {info.transacoes.length} transação{info.transacoes.length === 1 ? '' : 'ões'} · ver detalhes
                      </p>
                    </div>
                    <p className="font-display text-base font-bold text-primary">{currency(info.valorTotal)}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">Nenhuma transação registrada ainda.</p>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" leftIcon={<TrendingDown className="h-4 w-4" />} onClick={onSangria}>
          Registrar sangria
        </Button>
        <Button variant="danger" leftIcon={<Lock className="h-4 w-4" />} onClick={onClose}>
          Fechar caixa
        </Button>
      </div>

      <DetailModal
        open={!!detail}
        title={detailTitle}
        rows={detailRows}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}

function DetailModal({
  open,
  title,
  rows,
  onClose,
}: {
  open: boolean;
  title: string;
  rows: TxRow[];
  onClose: () => void;
}) {
  const total = rows.reduce((acc, r) => acc + (r.saida ? -r.valor : r.valor), 0);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      icon={<Wallet className="h-5 w-5" />}
      size="lg"
      disableBackdropClose
      footer={
        <div className="flex items-center justify-between">
          <p className="text-xs text-ink-muted">
            {rows.length} {rows.length === 1 ? 'item' : 'itens'}
          </p>
          <p className="font-display text-lg font-bold text-primary">{currency(total)}</p>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={<Wallet className="h-10 w-10" />} title="Sem movimentações" />
      ) : (
        <ul className="divide-y divide-divider">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span
                className={cn(
                  'rounded-md p-2',
                  r.saida ? 'bg-status-error-light text-status-error' : 'bg-soft-green text-primary'
                )}
              >
                <FormaIcon forma={r.meio ?? 'outro'} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-primary">{r.titulo}</p>
                {r.subtitulo && (
                  <p className="truncate text-xs text-ink-muted">{r.subtitulo}</p>
                )}
                <p className="text-[11px] text-ink-muted">
                  {r.meio ? FORMA_LABELS[r.meio] ?? r.meio : '—'}
                  {r.quando ? ` · ${dateTimeBR(r.quando)}` : ''}
                </p>
              </div>
              <p
                className={cn(
                  'whitespace-nowrap font-display text-base font-bold',
                  r.saida ? 'text-status-error' : 'text-primary'
                )}
              >
                {r.saida ? '-' : ''}
                {currency(r.valor)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function MetricCard({
  label,
  value,
  icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: 'success' | 'error' | 'warning';
  onClick?: () => void;
}) {
  const TONE: Record<string, string> = {
    success: 'text-status-success',
    error: 'text-status-error',
    warning: 'text-status-warning',
  };
  const inner = (
    <>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{label}</p>
        <span className={tone ? TONE[tone] : 'text-accent'}>{icon}</span>
      </div>
      <p className={cn('font-display text-xl font-bold', tone ? TONE[tone] : 'text-primary')}>
        {value}
      </p>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="rounded-lg bg-bg-card p-5 text-left shadow-card transition hover:shadow-elev focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        {inner}
      </button>
    );
  }
  return <Card>{inner}</Card>;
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
      title="Abrir caixa"
      icon={<LockOpen className="h-5 w-5" />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button
            variant="text"
            onClick={onClose}
            disabled={saving}
            className="text-accent hover:bg-accent/10"
          >
            Cancelar
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await onConfirm(saldoCents / 100);
              setSaving(false);
            }}
          >
            Abrir
          </Button>
        </div>
      }
    >
      <Input
        label="Saldo inicial em dinheiro"
        inputMode="numeric"
        value={currencyMaskFromCents(saldoCents)}
        onChange={(e) => setSaldoCents(currencyInputToCents(e.target.value))}
        hint="Valor em dinheiro disponível na gaveta no momento da abertura."
      />
    </Modal>
  );
}

function SangriaModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (input: { valor: number; motivo: string; meio: string }) => Promise<void>;
}) {
  const [valorCents, setValorCents] = useState(0);
  const [motivo, setMotivo] = useState('');
  const [meio, setMeio] = useState('dinheiro');
  const [saving, setSaving] = useState(false);
  const valor = valorCents / 100;
  useEffect(() => {
    if (open) {
      setValorCents(0);
      setMotivo('');
      setMeio('dinheiro');
      setSaving(false);
    }
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar sangria"
      icon={<TrendingDown className="h-5 w-5" />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="text" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              if (valor <= 0) return;
              if (!motivo.trim()) return;
              setSaving(true);
              await onConfirm({ valor, motivo: motivo.trim(), meio });
              setSaving(false);
            }}
          >
            Registrar
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Input
          label="Valor"
          inputMode="numeric"
          value={currencyMaskFromCents(valorCents)}
          onChange={(e) => setValorCents(currencyInputToCents(e.target.value))}
        />
        <Input
          label="Motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex: Troco, despesa fornecedor..."
        />
        <div>
          <label className="label">Meio</label>
          <select value={meio} onChange={(e) => setMeio(e.target.value)} className="input-field">
            <option value="dinheiro">Dinheiro</option>
            <option value="pix">Pix</option>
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
  const [saldoRealCents, setSaldoRealCents] = useState(Math.round(saldoEsperado * 100));
  const [obs, setObs] = useState('');
  const [saving, setSaving] = useState(false);
  const saldoReal = saldoRealCents / 100;
  useEffect(() => {
    if (open) {
      setSaldoRealCents(Math.round(saldoEsperado * 100));
      setObs('');
      setSaving(false);
    }
  }, [open, saldoEsperado]);

  const diff = saldoReal - saldoEsperado;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Fechar caixa"
      icon={<Lock className="h-5 w-5" />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="text" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await onConfirm(saldoReal, obs.trim() || undefined);
              setSaving(false);
            }}
          >
            Confirmar fechamento
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg bg-soft-green p-3">
          <p className="text-[11px] uppercase tracking-widest text-primary/70">Saldo esperado</p>
          <p className="font-display text-2xl font-bold text-primary">{currency(saldoEsperado)}</p>
        </div>
        <Input
          label="Saldo final em dinheiro contado"
          inputMode="numeric"
          value={currencyMaskFromCents(saldoRealCents)}
          onChange={(e) => setSaldoRealCents(currencyInputToCents(e.target.value))}
        />
        {Math.abs(diff) > 0.01 && (
          <p
            className={cn(
              'rounded-lg p-2 text-xs',
              diff >= 0 ? 'bg-status-success-light text-status-success' : 'bg-status-error-light text-status-error'
            )}
          >
            Diferença: {currency(diff)} {diff >= 0 ? '(sobra)' : '(falta)'}
          </p>
        )}
        <div>
          <label className="label">Observações (opcional)</label>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            rows={3}
            className="input-field resize-none"
            placeholder="Diferenças, ocorrências..."
          />
        </div>
      </div>
    </Modal>
  );
}
