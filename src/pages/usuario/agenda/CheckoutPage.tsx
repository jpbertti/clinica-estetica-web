import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Copy, CreditCard, Gift, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo } from '@/repositories/appointments';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { currency } from '@/utils/format';
import type { FidelidadeRecompensaModel, PagamentoConfigPublico } from '@/types/models';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';
import { BackButton } from '@/components/common/BackButton';
import { useT } from '@/i18n';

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
      .then((r) => { setRewards(r.rewards); setSaldo(r.saldo); })
      .catch(() => {});
  }, [clinicaId, userId]);

  // Ajusta o método default ao que a clínica aceita.
  useEffect(() => {
    if (!aceitaPix && aceitaCartao) setMetodo('cartao_credito');
    else if (aceitaPix && !aceitaCartao) setMetodo('pix');
  }, [aceitaPix, aceitaCartao]);

  // Gateway real (Asaas) ativo? Senão, o pagamento fica para o atendimento.
  const gatewayAtivo = !!cfg && cfg.ativo && cfg.provedor === 'asaas';
  const [pixData, setPixData] = useState<{ transacaoId: string; payload: string; qrBase64: string } | null>(null);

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
  const rewardDiscount = useMemo(() => {
    if (!selectedReward) return 0;
    switch (selectedReward.tipo) {
      case 'desconto_percentual':
        return Math.round(priceValue * Math.min(selectedReward.valor ?? 0, 100)) / 100;
      case 'credito_reais':
        return Math.min(selectedReward.valor ?? 0, priceValue);
      case 'servico_gratis':
      case 'produto_gratis':
        return priceValue;
      default:
        return 0; // brinde: sem desconto no valor
    }
  }, [selectedReward, priceValue]);

  const precoComDesconto = Math.max(0, priceValue - rewardDiscount);
  const valorACobrar = tipo === 'sinal' ? Math.round(precoComDesconto * pctSinal) / 100 : precoComDesconto;
  const servicePrice = currency(valorACobrar);

  const parcelaLabel = useMemo(() => {
    if (metodo !== 'cartao_credito' || parcelas <= 1 || valorACobrar <= 0) return null;
    return `${parcelas}${t('chk.installmentOf')}${(valorACobrar / parcelas).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
  }, [metodo, parcelas, valorACobrar, t]);

  if (!appointmentId || !data) {
    return (
      <div className="p-6">
        <p>{t('chk.noData')}</p>
        <button onClick={() => navigate('/agenda', { replace: true })} className="mt-3 text-primary underline">
          {t('chk.goAgenda')}
        </button>
      </div>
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
    try {
      // Resgata a recompensa (consome os pontos) antes de cobrar.
      if (rewardId && clinicaId && userId) {
        await fidelidadeRepo.resgatar(clinicaId, userId, rewardId, appointmentId);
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
          // Gateway não configurado → pagamento fica para o atendimento.
          if (res.code === 'gateway_not_configured') {
            semPagamentoOnline();
            return;
          }
          toast.error(res.message ?? t('chk.payError'));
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
        toast.error(t('chk.payError'));
        return;
      }

      semPagamentoOnline();
    } catch (e: any) {
      toast.error(e?.message ?? t('chk.payError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <BackButton className="-ml-1.5" />
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('chk.header')}
          </h1>
          <div className="w-9 shrink-0" />
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-6 md:px-6 lg:px-8">
          {/* Total */}
          <div className="rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase" style={{ color: COLOR_ACCENT }}>
                {t('chk.totalToPay')}
              </span>
              <span className="font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
                {servicePrice}
              </span>
            </div>
            {rewardDiscount > 0 && (
              <p className="mt-1 text-right text-[12px] font-semibold" style={{ color: COLOR_ACCENT }}>
                {t('pay.discount')}: -{currency(rewardDiscount)} ({selectedReward?.titulo})
              </p>
            )}
            {parcelaLabel && (
              <p className="mt-1 text-right text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                {parcelaLabel}
              </p>
            )}
            {tipo === 'sinal' && precoComDesconto > 0 && (
              <p className="mt-1 text-right text-[12px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                {t('chk.depositOf')} {pctSinal}% · {t('chk.remainingOf')} {currency(precoComDesconto - valorACobrar)} {t('chk.atClinic')}
              </p>
            )}
          </div>

          {/* Recompensa de fidelidade */}
          {rewards.length > 0 && (
            <div className="mt-5 rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
              <p className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: COLOR_PRIMARY }}>
                <Gift className="h-4 w-4" style={{ color: COLOR_ACCENT }} /> {t('pay.rewardLabel')} · {saldo} {t('cli.fid.pts')}
              </p>
              <select
                value={rewardId}
                onChange={(e) => setRewardId(e.target.value)}
                className="input-field"
              >
                <option value="">{t('pay.rewardNone')}</option>
                {rewards.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titulo} — {r.pontosCusto} {t('cli.fid.pts')}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Escolha do valor: sinal x total (quando a clínica permite) */}
          {permiteSinal && priceValue > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-center text-sm font-semibold" style={{ color: 'rgba(0,0,0,0.55)' }}>
                {t('chk.howMuchNow')}
              </p>
              <div className="grid grid-cols-2 gap-3">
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
            </div>
          )}

          {/* Seletor de método */}
          <div className={cn('mt-5 grid gap-3', aceitaPix && aceitaCartao ? 'grid-cols-2' : 'grid-cols-1')}>
            {aceitaPix && (
              <MetodoBtn
                active={metodo === 'pix'}
                onClick={() => { setMetodo('pix'); setPixData(null); }}
                icon={<i className="fa-brands fa-pix text-lg" aria-hidden />}
                label={t('forma.pix')}
              />
            )}
            {aceitaCartao && (
              <MetodoBtn
                active={metodo === 'cartao_credito'}
                onClick={() => { setMetodo('cartao_credito'); setPixData(null); }}
                icon={<CreditCard className="h-5 w-5" />}
                label={t('chk.card')}
              />
            )}
          </div>

          {/* Conteúdo do método */}
          {(metodo === 'cartao_credito' || pixData) && (
          <div className="mt-5 rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
            {metodo === 'pix' && pixData ? (
              <div className="flex flex-col items-center text-center">
                <div
                  className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-[18px] bg-white"
                  style={{ border: `1px solid ${COLOR_ACCENT}55` }}
                >
                  <img
                    src={`data:image/png;base64,${pixData.qrBase64}`}
                    alt="QR Code PIX"
                    className="h-full w-full object-contain"
                  />
                </div>
                <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#0001]" style={{ borderTopColor: COLOR_PRIMARY }} />
                  {t('chk.pixWaiting')}
                </p>

                {/* Código copia e cola visível para o cliente conferir */}
                <p className="mt-4 self-stretch text-left text-[11px] font-bold uppercase tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>
                  {t('chk.pixCode')}
                </p>
                <div
                  className="mt-1 max-h-24 w-full select-all overflow-auto break-all rounded-[12px] p-3 text-left text-[12px] leading-relaxed"
                  style={{ backgroundColor: `${COLOR_PRIMARY}0A`, color: 'rgba(0,0,0,0.7)' }}
                >
                  {pixData.payload}
                </div>
                <button
                  onClick={copiarPix}
                  className="mt-3 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-white"
                  style={{ backgroundColor: COLOR_PRIMARY }}
                >
                  <Copy className="h-4 w-4" /> {t('chk.copyPix')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Field label={t('chk.cardNumber')}>
                  <input
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(maskCard(e.target.value))}
                    placeholder="0000 0000 0000 0000"
                    className="input-field"
                  />
                </Field>
                <Field label={t('chk.cardName')}>
                  <input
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
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(maskExpiry(e.target.value))}
                      placeholder="MM/AA"
                      className="input-field"
                    />
                  </Field>
                  <Field label="CVV">
                    <input
                      inputMode="numeric"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(onlyDigits(e.target.value).slice(0, 4))}
                      placeholder="123"
                      className="input-field"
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
          )}

          <div className="mt-5 flex items-center justify-center gap-2 text-[12px]" style={{ color: 'rgba(0,0,0,0.45)' }}>
            <ShieldCheck className="h-4 w-4" style={{ color: COLOR_PRIMARY }} />
            {gatewayAtivo ? t('chk.secure') : simuladoPermitido ? t('chk.simulated') : t('chk.unavailable')}
          </div>

          {!pixData && (
            <button
              disabled={loading || !podeConfirmar}
              onClick={confirmar}
              className="mt-4 flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white transition enabled:active:scale-[.99] disabled:opacity-60"
              style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
            >
              {loading ? (
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : metodo === 'pix' ? (
                gatewayAtivo ? t('chk.payNow') : t('chk.alreadyPaid')
              ) : (
                t('chk.payNow')
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MetodoBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center justify-center gap-2 rounded-[15px] py-3 text-sm font-bold transition',
      )}
      style={
        active
          ? { backgroundColor: COLOR_PRIMARY, color: '#fff' }
          : { backgroundColor: '#fff', color: COLOR_PRIMARY, border: '1px solid #E0E0E0' }
      }
    >
      {icon}
      {label}
    </button>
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
      onClick={onClick}
      className="rounded-[15px] p-3 text-left transition"
      style={
        active
          ? { backgroundColor: `${COLOR_PRIMARY}0D`, border: `2px solid ${COLOR_PRIMARY}` }
          : { backgroundColor: '#fff', border: '1px solid #E0E0E0' }
      }
    >
      <span className="block text-[13px] font-bold" style={{ color: COLOR_PRIMARY }}>
        {title}
      </span>
      <span className="block font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
        {subtitle}
      </span>
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>
        {label}
      </span>
      {children}
    </label>
  );
}
