import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Copy, CreditCard, QrCode, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo } from '@/repositories/appointments';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { cn } from '@/lib/cn';
import { currency } from '@/utils/format';
import type { PagamentoConfigPublico } from '@/types/models';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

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

  // Ajusta o método default ao que a clínica aceita.
  useEffect(() => {
    if (!aceitaPix && aceitaCartao) setMetodo('cartao_credito');
    else if (aceitaPix && !aceitaCartao) setMetodo('pix');
  }, [aceitaPix, aceitaCartao]);

  const priceValue = Number(data?.priceValue ?? 0);
  const valorACobrar = tipo === 'sinal' ? Math.round(priceValue * pctSinal) / 100 : priceValue;
  const servicePrice = currency(valorACobrar);

  const parcelaLabel = useMemo(() => {
    if (metodo !== 'cartao_credito' || parcelas <= 1 || valorACobrar <= 0) return null;
    return `${parcelas}x de ${(valorACobrar / parcelas).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
  }, [metodo, parcelas, valorACobrar]);

  if (!appointmentId || !data) {
    return (
      <div className="p-6">
        <p>Dados do checkout não encontrados.</p>
        <button onClick={() => navigate('/agenda', { replace: true })} className="mt-3 text-primary underline">
          Ir para a agenda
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
      await navigator.clipboard.writeText(PIX_CODE);
      toast.success('Código Pix copiado!');
    } catch {
      toast.error('Não foi possível copiar.');
    }
  };

  const confirmar = async () => {
    if (!podeConfirmar) {
      toast.error('Preencha os dados do cartão.');
      return;
    }
    setLoading(true);
    try {
      await appointmentsRepo.registrarPagamentoOnline(appointmentId, {
        formaPagamento: metodo,
        parcelas: metodo === 'cartao_credito' ? parcelas : 1,
        tipo,
        valorPago: valorACobrar,
      });
      toast.success(tipo === 'sinal' ? 'Sinal pago!' : 'Pagamento aprovado!');
      if (successTo) {
        navigate(successTo, { replace: true });
      } else {
        const slugMatch = window.location.pathname.match(/\/c\/([^/]+)\//);
        const prefix = slugMatch ? `/c/${slugMatch[1]}` : '';
        navigate(`${prefix}/sucesso-agendamento`, {
          replace: true,
          state: { paid: tipo === 'total', sinal: tipo === 'sinal' },
        });
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao processar o pagamento.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-2xl">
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
            Checkout
          </h1>
          <div className="w-9 shrink-0" />
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-6 md:px-6 lg:px-8">
          {/* Total */}
          <div className="rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase" style={{ color: COLOR_ACCENT }}>
                Total a pagar
              </span>
              <span className="font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
                {servicePrice}
              </span>
            </div>
            {parcelaLabel && (
              <p className="mt-1 text-right text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                {parcelaLabel}
              </p>
            )}
            {tipo === 'sinal' && priceValue > 0 && (
              <p className="mt-1 text-right text-[12px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                Sinal de {pctSinal}% · restante de {currency(priceValue - valorACobrar)} na clínica
              </p>
            )}
          </div>

          {/* Escolha do valor: sinal x total (quando a clínica permite) */}
          {permiteSinal && priceValue > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-center text-sm font-semibold" style={{ color: 'rgba(0,0,0,0.55)' }}>
                Quanto deseja pagar agora?
              </p>
              <div className="grid grid-cols-2 gap-3">
                <ValorBtn
                  active={tipo === 'total'}
                  onClick={() => setTipo('total')}
                  title="Valor total"
                  subtitle={currency(priceValue)}
                />
                <ValorBtn
                  active={tipo === 'sinal'}
                  onClick={() => setTipo('sinal')}
                  title={`Sinal (${pctSinal}%)`}
                  subtitle={currency(Math.round(priceValue * pctSinal) / 100)}
                />
              </div>
            </div>
          )}

          {/* Seletor de método */}
          <div className={cn('mt-5 grid gap-3', aceitaPix && aceitaCartao ? 'grid-cols-2' : 'grid-cols-1')}>
            {aceitaPix && (
              <MetodoBtn active={metodo === 'pix'} onClick={() => setMetodo('pix')} icon={<QrCode className="h-5 w-5" />} label="Pix" />
            )}
            {aceitaCartao && (
              <MetodoBtn
                active={metodo === 'cartao_credito'}
                onClick={() => setMetodo('cartao_credito')}
                icon={<CreditCard className="h-5 w-5" />}
                label="Cartão"
              />
            )}
          </div>

          {/* Conteúdo do método */}
          <div className="mt-5 rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
            {metodo === 'pix' ? (
              <div className="flex flex-col items-center text-center">
                <div
                  className="flex h-44 w-44 items-center justify-center rounded-[18px]"
                  style={{ backgroundColor: `${COLOR_PRIMARY}0D`, border: `1px dashed ${COLOR_ACCENT}` }}
                >
                  <QrCode className="h-24 w-24" style={{ color: COLOR_PRIMARY }} />
                </div>
                <p className="mt-4 text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>
                  Escaneie o QR Code ou use o código copia e cola
                </p>
                <button
                  onClick={copiarPix}
                  className="mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold"
                  style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
                >
                  <Copy className="h-4 w-4" /> Copiar código Pix
                </button>
                <p className="mt-4 text-[12px]" style={{ color: 'rgba(0,0,0,0.45)' }}>
                  Após pagar no app do seu banco, toque em “Já paguei” abaixo.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <Field label="Número do cartão">
                  <input
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(maskCard(e.target.value))}
                    placeholder="0000 0000 0000 0000"
                    className="input-field"
                  />
                </Field>
                <Field label="Nome impresso no cartão">
                  <input
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value.toUpperCase())}
                    placeholder="COMO ESTÁ NO CARTÃO"
                    className="input-field"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Validade">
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
                <Field label="Parcelas">
                  <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="input-field">
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}x{valorACobrar > 0 ? ` de ${(valorACobrar / n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}
                        {n === 1 ? ' à vista' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center justify-center gap-2 text-[12px]" style={{ color: 'rgba(0,0,0,0.45)' }}>
            <ShieldCheck className="h-4 w-4" style={{ color: COLOR_PRIMARY }} />
            Ambiente de pagamento simulado (sem cobrança real).
          </div>

          <button
            disabled={loading || !podeConfirmar}
            onClick={confirmar}
            className="mt-4 flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white transition enabled:active:scale-[.99] disabled:opacity-60"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : metodo === 'pix' ? (
              'Já paguei'
            ) : (
              'Pagar agora'
            )}
          </button>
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
