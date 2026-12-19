import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { DollarSign, Gift, Percent, Receipt } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { cn } from '@/lib/cn';
import { moeda } from '@/utils/format';
import { recompensaValeNoAgendamento } from '@/utils/recompensa';
import { formaPagamentoLabel } from '@/utils/formaPagamento';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import type { AppointmentModel, FidelidadeRecompensaModel, FormaPagamento } from '@/types/models';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export interface PaymentResult {
  valor_original: number;
  desconto_valor: number;
  desconto_tipo: 'reais' | 'percentual' | null;
  desconto_motivo: string | null;
  valor_total: number;
  forma_pagamento: FormaPagamento;
  parcelas: number;
  convenio_nome: string | null;
  observacoes: string;
}

interface Props {
  open: boolean;
  appointment: AppointmentModel | null;
  descontoMaximoPercentual: number;
  /** Sobrescreve o valor a cobrar (ex.: sessão de pacote → valor do pacote). */
  valorOverride?: number;
  /**
   * Já pago online (ex.: o sinal do pacote do orçamento): cobra só o que
   * falta, mas o valor_total (faturamento e comissão) continua o cheio.
   */
  jaPagoOnline?: number;
  onClose: () => void;
  onConfirm: (result: PaymentResult) => Promise<void> | void;
}

const FORMAS: { value: FormaPagamento; labelKey: string }[] = [
  { value: 'dinheiro', labelKey: 'registrarPagamento.dinheiro' },
  { value: 'pix', labelKey: 'registrarPagamento.pix' },
  { value: 'cartao_credito', labelKey: 'registrarPagamento.credit' },
  { value: 'cartao_debito', labelKey: 'registrarPagamento.debit' },
  { value: 'convenio', labelKey: 'registrarPagamento.convenio' },
];

export function PaymentDialog({
  open,
  appointment,
  descontoMaximoPercentual,
  valorOverride,
  jaPagoOnline = 0,
  onClose,
  onConfirm,
}: Props) {
  const t = useT();
  const valorOriginal = useMemo(() => {
    if (valorOverride != null) return valorOverride;
    if (!appointment) return 0;
    return Number(
      appointment.valorOriginal ??
        appointment.valorTotal ??
        appointment.servicoPreco ??
        0
    );
  }, [appointment, valorOverride]);

  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('dinheiro');
  const [parcelas, setParcelas] = useState(1);
  const [convenioNome, setConvenioNome] = useState('');
  const [descontoTipo, setDescontoTipo] = useState<'reais' | 'percentual'>('reais');
  const [descontoInput, setDescontoInput] = useState('');
  const [descontoMotivo, setDescontoMotivo] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [saving, setSaving] = useState(false);

  // Fidelidade: recompensas resgatáveis do cliente nesta clínica.
  const [rewards, setRewards] = useState<FidelidadeRecompensaModel[]>([]);
  const [saldo, setSaldo] = useState(0);
  const [rewardId, setRewardId] = useState('');

  useEffect(() => {
    if (!open || !appointment?.clinicaId || !appointment?.clienteId) {
      setRewards([]);
      setSaldo(0);
      setRewardId('');
      return;
    }
    let cancel = false;
    fidelidadeRepo
      .listRedeemable(appointment.clinicaId, appointment.clienteId)
      .then((r) => {
        if (cancel) return;
        // Serviço grátis de outro serviço não vale aqui (item 2.5).
        setRewards(r.rewards.filter((x) => recompensaValeNoAgendamento(x, appointment.servicoId)));
        setSaldo(r.saldo);
      })
      .catch(() => {});
    setRewardId('');
    return () => {
      cancel = true;
    };
  }, [open, appointment?.clinicaId, appointment?.clienteId, appointment?.servicoId]);

  const applyReward = (r: FidelidadeRecompensaModel | undefined) => {
    if (!r) return;
    if (r.tipo === 'desconto_percentual') {
      setDescontoTipo('percentual');
      setDescontoInput(String(r.valor ?? 0));
    } else if (r.tipo === 'credito_reais') {
      setDescontoTipo('reais');
      setDescontoInput(String(r.valor ?? 0));
    } else if (r.tipo === 'servico_gratis') {
      setDescontoTipo('percentual');
      setDescontoInput('100');
    } else {
      // Produto grátis e brinde são entregues na clínica: o valor não muda (item 2.5).
      setDescontoInput('');
      return;
    }
    setDescontoMotivo(r.titulo);
  };

  useEffect(() => {
    if (!open || !appointment) return;
    setFormaPagamento((appointment.formaPagamento as FormaPagamento) ?? 'dinheiro');
    setParcelas(appointment.parcelas ?? 1);
    setConvenioNome(appointment.convenioNome ?? '');
    setDescontoTipo((appointment.descontoTipo as 'reais' | 'percentual') ?? 'reais');
    const desc = Number(appointment.descontoValor ?? 0);
    if (desc > 0) {
      if ((appointment.descontoTipo ?? 'reais') === 'percentual' && valorOriginal > 0) {
        setDescontoInput(((desc / valorOriginal) * 100).toFixed(2));
      } else {
        setDescontoInput(desc.toFixed(2));
      }
    } else {
      setDescontoInput('');
    }
    setDescontoMotivo(appointment.descontoMotivo ?? '');
    setObservacoes(appointment.observacoes ?? '');
    setSaving(false);
  }, [open, appointment, valorOriginal]);

  const descontoEmReais = useMemo(() => {
    const raw = Number(descontoInput.replace(',', '.'));
    if (Number.isNaN(raw) || raw <= 0) return 0;
    if (descontoTipo === 'percentual') {
      return (valorOriginal * Math.min(raw, 100)) / 100;
    }
    return Math.min(raw, valorOriginal);
  }, [descontoInput, descontoTipo, valorOriginal]);

  const valorTotal = Math.max(0, valorOriginal - descontoEmReais);

  // Quitação de um sinal pago online: já recebemos `valorPago`; na clínica
  // cobra-se apenas o restante, mas o valor_total (faturamento/comissão) é o cheio.
  const sinalDoAgendamento =
    !!appointment &&
    !appointment.pago &&
    appointment.pagamentoTipo === 'sinal' &&
    Number(appointment.valorPago ?? 0) > 0 &&
    valorOverride == null;
  const sinalPago = sinalDoAgendamento || jaPagoOnline > 0;
  const jaPago = sinalDoAgendamento ? Number(appointment?.valorPago ?? 0) : jaPagoOnline;
  const aReceberAgora = Math.max(0, valorTotal - jaPago);

  const descontoPercentual = valorOriginal > 0 ? (descontoEmReais / valorOriginal) * 100 : 0;
  const descontoExcedido = descontoPercentual > descontoMaximoPercentual + 0.001;

  const handleConfirm = async () => {
    if (descontoExcedido) {
      toast.error(
        `${t('registrarPagamento.discountExceedsA')}${descontoMaximoPercentual.toFixed(2)}${t('registrarPagamento.discountExceedsB')}`
      );
      return;
    }
    if (descontoEmReais > 0 && !descontoMotivo.trim()) {
      toast.error(t('registrarPagamento.discountReasonReq'));
      return;
    }
    if (formaPagamento === 'convenio' && !convenioNome.trim()) {
      toast.error(t('registrarPagamento.convenioReq'));
      return;
    }

    const payload: PaymentResult = {
      valor_original: valorOriginal,
      desconto_valor: descontoEmReais,
      desconto_tipo: descontoEmReais > 0 ? descontoTipo : null,
      desconto_motivo: descontoEmReais > 0 ? descontoMotivo.trim() : null,
      valor_total: valorTotal,
      forma_pagamento: formaPagamento,
      parcelas: formaPagamento === 'cartao_credito' ? parcelas : 1,
      convenio_nome: formaPagamento === 'convenio' ? convenioNome.trim() : null,
      observacoes: observacoes.trim(),
    };

    setSaving(true);
    // O resgate vem antes de gravar o pagamento; se a gravação falha, ele é
    // desfeito e os pontos voltam ao cliente (item 2.1).
    let resgatou = false;
    try {
      if (rewardId && appointment?.clinicaId && appointment?.clienteId) {
        await fidelidadeRepo.resgatar(
          appointment.clinicaId,
          appointment.clienteId,
          rewardId,
          appointment.id
        );
        resgatou = true;
      }
      await onConfirm(payload);
    } catch (e) {
      if (resgatou && appointment) {
        await fidelidadeRepo.desfazerResgate(appointment.id).catch(() => {});
      }
      toast.error(humanizeError(e, t('registrarPagamento.saveError')));
      setSaving(false);
      return;
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('agendaVisao.addPayment')}
      subtitle={appointment?.servicoNome ?? undefined}
      icon={<Receipt className="h-6 w-6" />}
      size="lg"
      disableBackdropClose
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-right">
            <p className="text-xs text-ink-muted">
              {sinalPago ? t('registrarPagamento.receiveNow') : t('registrarPagamento.totalToPay')}
            </p>
            <p className="num text-2xl font-bold text-primary">
              {moeda(sinalPago ? aReceberAgora : valorTotal)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="cancel"
              onClick={onClose}
              disabled={saving}
            >
              {t('comum.cancelar')}
            </Button>
            <Button onClick={handleConfirm} loading={saving}>
              {t('registrarPagamento.confirm')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {sinalPago && (
          <div className="rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
            <p className="font-semibold text-primary">
              {t('registrarPagamento.depositPaidOnline')}{moeda(jaPago)}
              {sinalDoAgendamento && appointment?.formaPagamento ? ` · ${formaPagamentoLabel(appointment.formaPagamento)}` : ''}
            </p>
            <p className="mt-0.5 text-ink-muted">
              {t('registrarPagamento.serviceValuePrefix')}{moeda(valorTotal)}{t('registrarPagamento.receiveAtClinic')}
              <span className="font-bold text-primary">{moeda(aReceberAgora)}</span>
            </p>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-soft-green px-4 py-3">
            <p className="text-xs text-primary/70">{t('registrarPagamento.originalValue')}</p>
            <p className="num text-lg font-bold text-primary">{moeda(valorOriginal)}</p>
          </div>
          <div className="rounded-lg bg-bg px-4 py-3">
            <p className="text-xs text-ink-muted">{t('registrarPagamento.discount')}</p>
            <p className="num text-lg font-bold text-status-error">
              -{moeda(descontoEmReais)}
            </p>
          </div>
        </div>

        <div>
          <label className="label">{t('registrarPagamento.method')}</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FORMAS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFormaPagamento(f.value)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm font-semibold transition',
                  formaPagamento === f.value
                    ? 'border-primary bg-primary text-white shadow-card'
                    : 'border-divider bg-bg-card text-ink hover:bg-bg'
                )}
              >
                {t(f.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {formaPagamento === 'cartao_credito' && (
          <div>
            <label className="label">{t('registrarPagamento.installments')}</label>
            <select
              value={parcelas}
              onChange={(e) => setParcelas(Number(e.target.value))}
              className="input-field"
            >
              {Array.from({ length: 18 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}x
                </option>
              ))}
            </select>
          </div>
        )}

        {formaPagamento === 'convenio' && (
          <Input
            label={t('registrarPagamento.convenioName')}
            value={convenioNome}
            onChange={(e) => setConvenioNome(e.target.value)}
            placeholder={t('registrarPagamento.convenioPlaceholder')}
          />
        )}

        {rewards.length > 0 && (
          <div className="rounded-lg border border-accent/30 bg-soft-gold/40 p-3">
            <label className="label inline-flex items-center gap-1.5">
              <Gift className="h-4 w-4 text-accent" /> {t('registrarPagamento.rewardLabel')} · {saldo} {t('appCliente.fid.pts')}
            </label>
            <select
              value={rewardId}
              onChange={(e) => {
                const id = e.target.value;
                setRewardId(id);
                applyReward(rewards.find((r) => r.id === id));
              }}
              className="input-field"
            >
              <option value="">{t('registrarPagamento.rewardNone')}</option>
              {rewards.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.titulo} ({r.pontosCusto} {t('appCliente.fid.pts')})
                </option>
              ))}
            </select>
            {rewardId && (
              <p className="mt-1.5 text-xs text-primary">{t('registrarPagamento.rewardApplied')}</p>
            )}
          </div>
        )}

        <div>
          <label className="label">{t('registrarPagamento.discount')}</label>
          <div className="concentric mb-2 inline-flex border border-divider bg-bg-card">
            <button
              type="button"
              onClick={() => setDescontoTipo('reais')}
              className={cn(
                'inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold',
                descontoTipo === 'reais' ? 'bg-primary text-white' : 'text-ink-muted'
              )}
            >
              <DollarSign className="h-3 w-3" /> R$
            </button>
            <button
              type="button"
              onClick={() => setDescontoTipo('percentual')}
              className={cn(
                'inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold',
                descontoTipo === 'percentual' ? 'bg-primary text-white' : 'text-ink-muted'
              )}
            >
              <Percent className="h-3 w-3" /> %
            </button>
          </div>
          {descontoTipo === 'reais' ? (
            <MoneyInput
              aria-label={t('registrarPagamento.discount')}
              value={Number(descontoInput) || null}
              onChange={(v) => setDescontoInput(v == null ? '' : v.toFixed(2))}
              hint={
                descontoMaximoPercentual < 100
                  ? `${t('registrarPagamento.maxAllowed')}${descontoMaximoPercentual.toFixed(2)}%`
                  : undefined
              }
              error={descontoExcedido ? t('registrarPagamento.discountAboveMax') : undefined}
            />
          ) : (
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              aria-label={t('registrarPagamento.discount')}
              value={descontoInput}
              onChange={(e) => setDescontoInput(e.target.value)}
              placeholder="0,00"
              rightIcon={<Percent className="h-3.5 w-3.5" />}
              className="num"
              hint={
                descontoMaximoPercentual < 100
                  ? `${t('registrarPagamento.maxAllowed')}${descontoMaximoPercentual.toFixed(2)}%`
                  : undefined
              }
              error={descontoExcedido ? t('registrarPagamento.discountAboveMax') : undefined}
            />
          )}
          {descontoEmReais > 0 && (
            <div className="mt-3">
              <Input
                label={t('registrarPagamento.discountReason')}
                value={descontoMotivo}
                onChange={(e) => setDescontoMotivo(e.target.value)}
                placeholder={t('registrarPagamento.discountReasonPlaceholder')}
              />
            </div>
          )}
        </div>

        <div>
          <label className="label">{t('registrarPagamento.notes')}</label>
          <textarea
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            rows={3}
            className="input-field resize-none"
            placeholder={t('registrarPagamento.notesPlaceholder')}
          />
        </div>
      </div>
    </Modal>
  );
}
