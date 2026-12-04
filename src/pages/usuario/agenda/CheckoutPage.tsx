import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarX, Copy, CreditCard, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { currency } from '@/utils/format';
import { descontoDaRecompensa, recompensaValeNoAgendamento } from '@/utils/recompensa';
import type { FidelidadeRecompensaModel, PagamentoConfigPublico } from '@/types/models';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { humanizeError } from '@/lib/errors';

type Metodo = 'pix' | 'cartao_credito';

// Código Pix "copia e cola" fictício (checkout simulado, sem gateway real).
const PIX_CODE =
  '00020126360014BR.GOV.BCB.PIX0114+5500000000000520400005303986540510.005802BR5913CLINICA ESTET6009SAO PAULO62070503***6304ABCD';

function onlyDigits(s: string) {
  return s.replace(/\D/g, '');
}
function maskCard(v: string) {
  return onlyDigits(v).slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}
function maskExpiry(v: string) {
  const d = onlyDigits(v).slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}/${d.slice(2)}`;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const t = useT();
  const stateData = (useLocation().state as any) ?? {};
  const data = stateData.bookingData;
  const appointmentId = stateData.appointmentId as string | undefined;
  // Para onde ir após aprovar (ex.: vindo do /detalhes-agendamento → /agenda).
  // Sem isso, segue o fluxo padrão de novo agendamento (tela de sucesso).
  const successTo = stateData.successTo as string | undefined;
  const clinicaId = stateData.clinicaId as string | undefined;

  // Config de pagamento da clínica (meios aceitos + sinal). Vem no state ou é
  // buscada via RPC público; fallback permissivo se indisponível.
  const [cfg, setCfg] = useState<PagamentoConfigPublico | null>(
    (stateData.payCfg as PagamentoConfigPublico | undefined) ?? null,
  );
  useEffect(() => {
    if (cfg || !clinicaId) return;
    pagamentosRepo.getConfigPublica(clinicaId).then(setCfg).catch(() => {});
  }, [cfg, clinicaId]);

  const aceitaPix = cfg ? cfg.aceitaPix : true;
  const aceitaCartao = cfg ? cfg.aceitaCartao : true;
  const permiteSinal = !!cfg?.permiteSinal;
  const pctSinal = Math.min(Math.max(cfg?.percentualSinal ?? 50, 1), 100);

  const [metodo, setMetodo] = useState<Metodo>('pix');
  const [tipo, setTipo] = useState<'total' | 'sinal'>('total');
  const [parcelas, setParcelas] = useState(1);
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [loading, setLoading] = useState(false);

  // Fidelidade: recompensas resgatáveis do cliente nesta clínica.
  const userId = useAuth((s) => s.userId);
  const [rewards, setRewards] = useState<FidelidadeRecompensaModel[]>([]);
  const [saldo, setSaldo] = useState(0);
  const [rewardId, setRewardId] = useState('');
  useEffect(() => {
    if (!clinicaId || !userId) return;
    fidelidadeRepo
      .listRedeemable(clinicaId, userId)
      .then((r) => {
        // Serviço grátis de outro serviço não vale aqui (item 2.5).
        setRewards(r.rewards.filter((x) => recompensaValeNoAgendamento(x, data?.serviceId)));
        setSaldo(r.saldo);
      })
      .catch(() => {});
  }, [clinicaId, userId, data?.serviceId]);

  // Ajusta o método default ao que a clínica aceita.
  useEffect(() => {
    if (!aceitaPix && aceitaCartao) setMetodo('cartao_credito');
    else if (aceitaPix && !aceitaCartao) setMetodo('pix');
  }, [aceitaPix, aceitaCartao]);

  // Gateway real (Asaas) ativo? Senão, o pagamento fica para o atendimento.
  const gatewayAtivo = !!cfg && cfg.ativo && cfg.provedor === 'asaas';
  const [pixData, setPixData] = useState<{ transacaoId: string; payload: string; qrBase64: string } | null>(null);

  // Voltou ao checkout com um Pix já gerado hoje: mostra o mesmo QR (item 1.6).
  useEffect(() => {
    if (!gatewayAtivo || !appointmentId) return;
    let ativo = true;
    pagamentosRepo
      .pixPendente(appointmentId)
      .then((pix) => {
        if (!ativo || !pix) return;
        setMetodo('pix');
        setTipo(pix.tipo);
        setPixData({ transacaoId: pix.transacaoId, payload: pix.payload, qrBase64: pix.qrBase64 });
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [gatewayAtivo, appointmentId]);

  const goSuccess = (sinal: boolean) => {
    toast.success(sinal ? t('chk.depositPaid') : t('chk.paymentApproved'));
    if (successTo) {
      navigate(successTo, { replace: true });
      return;
    }
    const slugMatch = window.location.pathname.match(/\/c\/([^/]+)\//);
    const prefix = slugMatch ? `/c/${slugMatch[1]}` : '';
    navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: !sinal, sinal } });
  };

  // PIX do gateway é assíncrono: aguarda a confirmação (webhook) por polling.
  useEffect(() => {
    if (!pixData) return;
    let active = true;
    const iv = setInterval(async () => {
      try {
        const st = await pagamentosRepo.getTransacaoStatus(pixData.transacaoId);
        if (!active) return;
        if (st === 'confirmado') {
          clearInterval(iv);
          goSuccess(tipo === 'sinal');
        } else if (st === 'falhou' || st === 'estornado') {
          clearInterval(iv);
          setPixData(null);
          toast.error(t('chk.payError'));
        }
      } catch {
        /* tenta de novo no próximo tick */
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(iv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixData]);

  const priceValue = Number(data?.priceValue ?? 0);

  // Desconto da recompensa selecionada sobre o preço cheio.
  const selectedReward = rewards.find((r) => r.id === rewardId);
  // Produto grátis e brinde são entregues na clínica: não descontam (item 2.5).
  const rewardDiscount = descontoDaRecompensa(selectedReward, priceValue);

  const precoComDesconto = Math.max(0, priceValue - rewardDiscount);
  const valorACobrar = tipo === 'sinal' ? Math.round(precoComDesconto * pctSinal) / 100 : precoComDesconto;
  const servicePrice = currency(valorACobrar);

  const parcelaLabel = useMemo(() => {
    if (metodo !== 'cartao_credito' || parcelas <= 1 || valorACobrar <= 0) return null;
    return `${parcelas}${t('chk.installmentOf')}${(valorACobrar / parcelas).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
  }, [metodo, parcelas, valorACobrar, t]);

  if (!appointmentId || !data) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('chk.noData')}
        action={<Button onClick={() => navigate('/agenda', { replace: true })}>{t('chk.goAgenda')}</Button>}
      />
    );
  }

  const cartaoValido =
    onlyDigits(cardNumber).length >= 13 &&
    cardName.trim().length >= 3 &&
    onlyDigits(cardExpiry).length === 4 &&
    onlyDigits(cardCvv).length >= 3;

  const podeConfirmar = metodo === 'pix' || cartaoValido;

  const copiarPix = async () => {
    try {
      await navigator.clipboard.writeText(pixData?.payload ?? PIX_CODE);
      toast.success(t('chk.pixCopied'));
    } catch {
      toast.error(t('chk.copyError'));
    }
  };

  // Sem gateway real: em produção o cliente paga no atendimento (o agendamento
  // fica pendente de pagamento). Só em desenvolvimento, com
  // VITE_CHECKOUT_SIMULADO=true, dá para simular a tela de sucesso — sem gravar
  // nada no banco (o banco recusa "pago" vindo do navegador).
  const simuladoPermitido = import.meta.env.DEV && import.meta.env.VITE_CHECKOUT_SIMULADO === 'true';
  const semPagamentoOnline = () => {
    if (simuladoPermitido) {
      toast(t('chk.simulatedDone'));
      goSuccess(tipo === 'sinal');
      return;
    }
    toast.error(t('chk.unavailable'));
    if (successTo) {
      navigate(successTo, { replace: true });
      return;
    }
    const slugMatch = window.location.pathname.match(/\/c\/([^/]+)\//);
    const prefix = slugMatch ? `/c/${slugMatch[1]}` : '';
    navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: false, sinal: false } });
  };

  const confirmar = async () => {
    if (!podeConfirmar) {
      toast.error(t('chk.fillCard'));
      return;
    }
    setLoading(true);
    // O resgate é feito antes de cobrar (o desconto entra no valor cobrado).
    // Se a cobrança falha, ele é desfeito: os pontos voltam e o cliente tenta
    // de novo (item 2.1). Repetir o mesmo resgate não gasta pontos de novo.
    let resgatou = false;
    const desfazerResgate = async () => {
      if (!resgatou) return;
      resgatou = false;
      try {
        await fidelidadeRepo.desfazerResgate(appointmentId);
      } catch {
        /* fica aplicado; a próxima tentativa reaproveita o mesmo resgate */
      }
    };
    try {
      if (rewardId && clinicaId && userId) {
        await fidelidadeRepo.resgatar(clinicaId, userId, rewardId, appointmentId);
        resgatou = true;
      }

      if (gatewayAtivo) {
        const res = await pagamentosRepo.processPayment({
          appointmentId,
          metodo,
          tipo,
          parcelas: metodo === 'cartao_credito' ? parcelas : 1,
          card:
            metodo === 'cartao_credito'
              ? {
                  holderName: cardName.trim(),
                  number: onlyDigits(cardNumber),
                  expiryMonth: onlyDigits(cardExpiry).slice(0, 2),
                  expiryYear: '20' + onlyDigits(cardExpiry).slice(2, 4),
                  ccv: cardCvv,
                }
              : undefined,
        });

        if (!res.ok) {
          // Gateway não configurado → pagamento fica para o atendimento,
          // com o resgate já aplicado no agendamento.
          if (res.code === 'gateway_not_configured') {
            semPagamentoOnline();
            return;
          }
          await desfazerResgate();
          toast.error(humanizeError(res, t('chk.payError')));
          return;
        }
        if (res.status === 'confirmado') {
          goSuccess(tipo === 'sinal');
          return;
        }
        // PIX pendente → mostra o QR real e aguarda o webhook confirmar.
        if (res.pix && res.transacaoId) {
          setPixData({ transacaoId: res.transacaoId, payload: res.pix.payload, qrBase64: res.pix.qrBase64 });
          toast(t('chk.pixWaiting'));
          return;
        }
        await desfazerResgate();
        toast.error(t('chk.payError'));
        return;
      }

      semPagamentoOnline();
    } catch (e: any) {
      await desfazerResgate();
      toast.error(humanizeError(e, t('chk.payError')));
    } finally {
      setLoading(false);
    }
  };

  const noFluxo = /^\/c\/[^/]+\/checkout/.test(window.location.pathname);
  const textoBotao = metodo === 'pix' && !gatewayAtivo ? t('chk.alreadyPaid') : t('chk.payNow');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-3xl flex-1 pt-6">
        {/* Passo 3 só quando vem do fluxo de reserva (/c/:slug/checkout); pagar depois pela agenda não é fluxo. */}
        {noFluxo && <FlowSteps passos={['horario', 'confirmacao', 'pagamento']} atual="pagamento" />}
        <PageHeader back fit title={t('chk.header')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Total */}
          <section className="rounded-2xl bg-bg-card p-5 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-ink">{t('chk.totalToPay')}</span>
              <span key={servicePrice} className="anim-swap num text-2xl font-bold text-primary">
                {servicePrice}
              </span>
            </div>
            {(rewardDiscount > 0 || parcelaLabel || (tipo === 'sinal' && precoComDesconto > 0)) && (
              <div className="mt-2 space-y-1 text-right text-sm text-ink-muted">
                {rewardDiscount > 0 && (
                  <p>
                    {t('pay.discount')}: <span className="num">-{currency(rewardDiscount)}</span> ({selectedReward?.titulo})
                  </p>
                )}
                {parcelaLabel && <p className="num">{parcelaLabel}</p>}
                {tipo === 'sinal' && precoComDesconto > 0 && (
                  <p>
                    {t('chk.depositOf')} {pctSinal}% · {t('chk.remainingOf')}{' '}
                    <span className="num">{currency(precoComDesconto - valorACobrar)}</span> {t('chk.atClinic')}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Recompensa de fidelidade */}
          {rewards.length > 0 && (
            <section>
              <p className="eyebrow">
                {saldo} {t('cli.fid.pts')}
              </p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('pay.rewardLabel')}</h2>
              <select
                value={rewardId}
                onChange={(e) => setRewardId(e.target.value)}
                className="input-field mt-4"
                aria-label={t('pay.rewardLabel')}
              >
                <option value="">{t('pay.rewardNone')}</option>
                {rewards.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titulo} ({r.pontosCusto} {t('cli.fid.pts')})
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Sinal x total (quando a clínica permite) */}
          {permiteSinal && priceValue > 0 && (
            <section>
              <p className="eyebrow">{t('chk.amountEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('chk.howMuchNow')}</h2>
              <div role="radiogroup" aria-label={t('chk.howMuchNow')} className="mt-4 grid grid-cols-2 gap-3">
                <ValorBtn
                  active={tipo === 'total'}
                  onClick={() => setTipo('total')}
                  title={t('chk.fullAmount')}
                  subtitle={currency(precoComDesconto)}
                />
                <ValorBtn
                  active={tipo === 'sinal'}
                  onClick={() => setTipo('sinal')}
                  title={`${t('chk.deposit')} (${pctSinal}%)`}
                  subtitle={currency(Math.round(precoComDesconto * pctSinal) / 100)}
                />
              </div>
            </section>
          )}

          {/* Forma de pagamento */}
          <section>
            <p className="eyebrow">{t('opt.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('chk.methodTitle')}</h2>
            {aceitaPix && aceitaCartao && (
              <Tabs<Metodo>
                className="mt-4"
                value={metodo}
                onChange={(m) => {
                  setMetodo(m);
                  setPixData(null);
                }}
                items={[
                  { id: 'pix', label: t('forma.pix'), icon: <PixIcon className="h-4 w-4" /> },
                  { id: 'cartao_credito', label: t('chk.card'), icon: <CreditCard className="h-4 w-4" /> },
                ]}
              />
            )}

            <div className="mt-4 rounded-2xl bg-bg-card p-5 shadow-card">
              {metodo === 'pix' && pixData ? (
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-bg-card">
                    <img
                      loading="eager"
                      decoding="async"
                      src={`data:image/png;base64,${pixData.qrBase64}`}
                      alt={t('chk.scanQr')}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                    <Spinner size="sm" className="text-primary" />
                    {t('chk.pixWaiting')}
                  </p>

                  {/* Código copia e cola visível para o cliente conferir */}
                  <p className="meta-label mt-4 self-stretch text-left">{t('chk.pixCode')}</p>
                  <div className="mt-1 max-h-24 w-full select-all overflow-auto break-all rounded-xl bg-bg p-3 text-left text-xs leading-relaxed text-ink-muted">
                    {pixData.payload}
                  </div>
                  <Button className="mt-3" leftIcon={<Copy className="h-4 w-4" />} onClick={copiarPix}>
                    {t('chk.copyPix')}
                  </Button>
                </div>
              ) : metodo === 'pix' ? (
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <PixIcon className="h-5 w-5" />
                  </span>
                  <p className="text-sm text-ink-muted">{t('chk.pixHint')}</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <Field label={t('chk.cardNumber')}>
                    <input
                      inputMode="numeric"
                      autoComplete="cc-number"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(maskCard(e.target.value))}
                      placeholder="0000 0000 0000 0000"
                      className="input-field num"
                    />
                  </Field>
                  <Field label={t('chk.cardName')}>
                    <input
                      autoComplete="cc-name"
                      value={cardName}
                      onChange={(e) => setCardName(e.target.value.toUpperCase())}
                      placeholder={t('chk.cardNamePlaceholder')}
                      className="input-field"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t('chk.expiry')}>
                      <input
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(maskExpiry(e.target.value))}
                        placeholder="MM/AA"
                        className="input-field num"
                      />
                    </Field>
                    <Field label="CVV">
                      <input
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        value={cardCvv}
                        onChange={(e) => setCardCvv(onlyDigits(e.target.value).slice(0, 4))}
                        placeholder="123"
                        className="input-field num"
                      />
                    </Field>
                  </div>
                  <Field label={t('chk.installments')}>
                    <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="input-field">
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x{valorACobrar > 0 ? ` ${t('chk.of')} ${(valorACobrar / n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}
                          {n === 1 ? t('chk.cashSuffix') : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {!pixData && (
        <StickyActionBar stack>
          {/* Mesma largura da coluna do conteúdo. */}
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 md:px-6 lg:px-8">
            <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-muted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
              {gatewayAtivo ? t('chk.secure') : simuladoPermitido ? t('chk.simulated') : t('chk.unavailable')}
            </p>
            <Button size="lg" className="w-full" disabled={!podeConfirmar} loading={loading} onClick={confirmar}>
              {textoBotao}
            </Button>
          </div>
        </StickyActionBar>
      )}
    </div>
  );
}

function ValorBtn({
  active,
  onClick,
  title,
  subtitle,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'press rounded-2xl border bg-bg-card p-4 text-left shadow-card transition-colors duration-fast',
        active ? 'border-primary ring-2 ring-primary/15' : 'border-divider hover:border-primary/40',
      )}
    >
      <span className="block text-sm font-semibold text-ink">{title}</span>
      <span className="num block text-lg font-bold text-primary">{subtitle}</span>
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
