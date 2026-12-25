import { useContext, useEffect, useMemo, useState } from 'react';
import { UNSAFE_DataRouterContext, useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { Building2, CalendarX, ExternalLink, ShieldCheck } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { moeda } from '@/utils/format';
import { descontoDaRecompensa, recompensaValeNoAgendamento } from '@/utils/recompensa';
import type { FidelidadeRecompensaModel, PagamentoConfigPublico } from '@/types/models';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { linkPagamentoSeguro } from '@/utils/linkPagamento';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { humanizeError } from '@/lib/errors';
import type { EstadoPagamento } from '@/types/navegacao';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';
import { CampoCupom } from '@/features/cuponsClinica/CampoCupom';
import { apagarSessao, gravarSessao, lerSessao } from '@/lib/armazenamento';
import type { CupomNoAgendamento } from '@/repositories/cuponsClinica';
import { copiarTexto } from '@/lib/copiar';
import { faltasRepo } from '@/repositories/faltas';
import { AvisoSinalExigido } from '@/features/faltas/AvisosReserva';

const Copiar = iconeSistema('copiar');

const Cartao = iconeSistema('cartao');

type Metodo = 'pix' | 'cartao_credito';

// O checkout da reserva guarda o que recebeu na aba: atualizar a página volta
// para a mesma cobrança, com os dados do agendamento.
const CHAVE_RESERVA = 'lembre:checkout:reserva';
const ehCheckoutDaReserva = (caminho: string) => /^\/c\/[^/]+\/checkout/.test(caminho);
const temAlvo = (e: EstadoPagamento | null | undefined): e is EstadoPagamento =>
  !!e && !!(e.appointmentId || e.contratoId || e.orcamentoId);
function estadoGuardado(): EstadoPagamento {
  try {
    const e = JSON.parse(lerSessao(CHAVE_RESERVA) ?? 'null') as EstadoPagamento | null;
    return temAlvo(e) ? e : {};
  } catch {
    return {};
  }
}

// Código Pix "copia e cola" fictício (checkout simulado, sem gateway real).
const PIX_CODE =
  '00020126360014BR.GOV.BCB.PIX0114+5500000000000520400005303986540510.005802BR5913CLINICA ESTET6009SAO PAULO62070503***6304ABCD';

// Página de pagamento do Asaas numa aba nova (o app segue aguardando aqui).
function abrirPagina(link: string) {
  window.open(link, '_blank', 'noopener,noreferrer');
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const estadoDaRota = location.state as EstadoPagamento | null;
  const naReserva = ehCheckoutDaReserva(location.pathname);
  const [stateData] = useState<EstadoPagamento>(() =>
    temAlvo(estadoDaRota) ? estadoDaRota : naReserva ? estadoGuardado() : (estadoDaRota ?? {}),
  );
  const data = stateData.bookingData;
  const appointmentId = stateData.appointmentId;
  // Para onde ir após aprovar (ex.: vindo do /detalhes-agendamento → /agenda).
  // Sem isso, segue o fluxo padrão de novo agendamento (tela de sucesso).
  const successTo = stateData.successTo;
  const clinicaId = stateData.clinicaId;
  // Contrato de pacote: paga o valor todo, sem sinal nem recompensa.
  const contratoId = stateData.contratoId;
  const ehPacote = !!contratoId;
  // Orçamento aprovado: o sinal do próprio orçamento ou o total, sem recompensa.
  const orcamentoId = stateData.orcamentoId;
  const ehOrcamento = !!orcamentoId && !ehPacote;
  const alvoId = contratoId ?? orcamentoId ?? appointmentId;
  const campoAlvo = ehPacote ? 'pacote_contratado_id' : ehOrcamento ? 'orcamento_id' : 'agendamento_id';
  // Reserva avulsa, logo depois de confirmar: a cliente só sai daqui pagando
  // (ou ao sucesso, quando o pagamento online não está disponível).
  const reservaAvulsa = naReserva && !ehPacote && !ehOrcamento && !successTo && !!appointmentId;
  useEffect(() => {
    if (naReserva && temAlvo(stateData)) gravarSessao(CHAVE_RESERVA, JSON.stringify(stateData));
  }, [naReserva, stateData]);

  // Config de pagamento da clínica (meios aceitos + sinal). Vem no state ou é
  // buscada via RPC público; fallback permissivo se indisponível.
  const [cfg, setCfg] = useState<PagamentoConfigPublico | null>(
    stateData.payCfg ?? null,
  );
  useEffect(() => {
    if (cfg || !clinicaId) return;
    pagamentosRepo.getConfigPublica(clinicaId).then(setCfg).catch(() => {});
  }, [cfg, clinicaId]);

  const aceitaPix = cfg ? cfg.aceitaPix : true;
  const aceitaCartao = cfg ? cfg.aceitaCartao : true;
  // Política de faltas (13.2): a reserva pode pedir o sinal mesmo sem a clínica
  // oferecer; sem o pagamento até a hora marcada, o banco cancela a reserva.
  const [sinalExigidoAte, setSinalExigidoAte] = useState<string | null>(null);
  useEffect(() => {
    if (ehPacote || ehOrcamento || !appointmentId) return;
    let vivo = true;
    faltasRepo
      .sinalExigidoAte(appointmentId)
      .catch((e) => {
        captureError(e, { onde: 'checkout.sinalExigido' });
        return null;
      })
      .then((ate) => vivo && setSinalExigidoAte(ate));
    return () => {
      vivo = false;
    };
  }, [ehPacote, ehOrcamento, appointmentId]);
  const sinalExigido = !!sinalExigidoAte;
  const permiteSinal = ehOrcamento
    ? stateData.orcamentoSinalPct != null
    : (!!cfg?.permiteSinal || sinalExigido) && !ehPacote;
  const pctSinal = Math.min(Math.max((ehOrcamento ? stateData.orcamentoSinalPct : cfg?.percentualSinal) ?? 50, 1), 100);

  const [metodo, setMetodo] = useState<Metodo>('pix');
  const [tipo, setTipo] = useState<'total' | 'sinal'>('total');
  const [parcelas, setParcelas] = useState(1);
  const [loading, setLoading] = useState(false);
  // A cobrança online exige CPF; quem ainda não tem informa aqui e segue pagando.
  const [pedirCpf, setPedirCpf] = useState(false);

  // Fidelidade: recompensas resgatáveis do cliente nesta clínica.
  const userId = useAuth((s) => s.userId);
  const [rewards, setRewards] = useState<FidelidadeRecompensaModel[]>([]);
  const [saldo, setSaldo] = useState(0);
  const [rewardId, setRewardId] = useState('');
  useEffect(() => {
    if (!clinicaId || !userId || ehPacote || ehOrcamento) return;
    fidelidadeRepo
      .listRedeemable(clinicaId, userId)
      .then((r) => {
        // Serviço grátis de outro serviço não vale aqui (item 2.5).
        setRewards(r.rewards.filter((x) => recompensaValeNoAgendamento(x, data?.serviceId)));
        setSaldo(r.saldo);
      })
      .catch(() => {});
  }, [clinicaId, userId, data?.serviceId, ehPacote, ehOrcamento]);

  // Ajusta o método default ao que a clínica aceita.
  useEffect(() => {
    if (!aceitaPix && aceitaCartao) setMetodo('cartao_credito');
    else if (aceitaPix && !aceitaCartao) setMetodo('pix');
  }, [aceitaPix, aceitaCartao]);

  // Gateway real (Asaas) ativo? Senão, o pagamento fica para o atendimento.
  const gatewayAtivo = !!cfg && cfg.ativo && cfg.provedor === 'asaas';
  const [pixData, setPixData] = useState<{ transacaoId: string; payload: string; qrBase64: string } | null>(null);
  // Cartão: a pessoa paga na página do Asaas (item 2.14); aqui só o link.
  const [cartaoData, setCartaoData] = useState<{ transacaoId: string; link: string } | null>(null);
  const transacaoAguardando = pixData?.transacaoId ?? cartaoData?.transacaoId ?? null;
  // Com uma cobrança gerada, a tela mostra só ela: trocar de forma de
  // pagamento passa pelo botão que cancela a cobrança.
  const cobrancaGerada = !!pixData || !!cartaoData;
  const [cancelando, setCancelando] = useState(false);
  // "Prefiro pagar na clínica" em andamento (cancela a cobrança antes de sair).
  const [indoParaClinica, setIndoParaClinica] = useState(false);

  // Voltou ao checkout com um Pix (item 1.6) ou uma página de cartão (item
  // 2.14) de hoje: mostra o mesmo QR ou o mesmo link.
  useEffect(() => {
    if (!gatewayAtivo || !alvoId) return;
    let ativo = true;
    (async () => {
      const pix = await pagamentosRepo.pixPendente(alvoId, campoAlvo).catch(() => null);
      if (!ativo) return;
      if (pix) {
        setMetodo('pix');
        setTipo(pix.tipo);
        setPixData({ transacaoId: pix.transacaoId, payload: pix.payload, qrBase64: pix.qrBase64 });
        return;
      }
      const cartao = await pagamentosRepo.cartaoPendente(alvoId, campoAlvo).catch(() => null);
      if (!ativo || !cartao) return;
      setMetodo('cartao_credito');
      setTipo(cartao.tipo);
      setParcelas(cartao.parcelas);
      setCartaoData({ transacaoId: cartao.transacaoId, link: cartao.link });
    })();
    return () => {
      ativo = false;
    };
  }, [gatewayAtivo, alvoId, campoAlvo]);

  const goSuccess = (sinal: boolean) => {
    toast.success(
      ehPacote ? t('checkout.pkgPaid') : ehOrcamento ? t('checkout.quotePaid') : sinal ? t('checkout.depositPaid') : t('checkout.paymentApproved'),
    );
    if (successTo) {
      navigate(successTo, { replace: true, state: stateData.successState });
      return;
    }
    apagarSessao(CHAVE_RESERVA);
    const slugMatch = window.location.pathname.match(/\/c\/([^/]+)\//);
    const prefix = slugMatch ? `/c/${slugMatch[1]}` : '';
    navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: !sinal, sinal } });
  };

  // Pix e cartão do gateway são assíncronos: aguarda a confirmação (webhook)
  // por polling.
  const acompanharPagamento = useEvento(() => {
    if (!transacaoAguardando) return;
    let active = true;
    let falhaRegistrada = false;
    const iv = setInterval(async () => {
      try {
        const st = await pagamentosRepo.getTransacaoStatus(transacaoAguardando);
        if (!active) return;
        if (st === 'confirmado') {
          clearInterval(iv);
          goSuccess(tipo === 'sinal');
        } else if (st === 'falhou' || st === 'estornado') {
          clearInterval(iv);
          setPixData(null);
          setCartaoData(null);
          toast.error(t('checkout.payError'));
        }
      } catch (e) {
        // Tenta de novo no próximo tick; registra só a primeira falha desta espera.
        if (!falhaRegistrada) captureError(e, { onde: 'checkout.statusTransacao' });
        falhaRegistrada = true;
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(iv);
    };
  });
  useEffect(() => acompanharPagamento(), [transacaoAguardando, acompanharPagamento]);

  // Cupom da clínica (item 12.8): já está gravado no agendamento; o valor
  // cobrado é o total com desconto. Tirado, volta ao valor cheio do cupom.
  const [cupom, setCupom] = useState<CupomNoAgendamento | null>(null);
  const [precoCheio, setPrecoCheio] = useState<number | null>(null);
  const mudouCupom = (c: CupomNoAgendamento | null) => {
    if (c) setPrecoCheio(c.valorOriginal);
    setCupom(c);
  };
  const aceitaCupom = !ehPacote && !ehOrcamento && !!appointmentId;
  const priceValue = cupom ? cupom.total : (precoCheio ?? Number(data?.priceValue ?? 0));

  // Desconto da recompensa selecionada sobre o preço cheio.
  const selectedReward = rewards.find((r) => r.id === rewardId);
  // Produto grátis e brinde são entregues na clínica: não descontam (item 2.5).
  const rewardDiscount = descontoDaRecompensa(selectedReward, priceValue);

  const precoComDesconto = Math.max(0, priceValue - rewardDiscount);
  const valorACobrar = tipo === 'sinal' ? Math.round(precoComDesconto * pctSinal) / 100 : precoComDesconto;
  const servicePrice = moeda(valorACobrar);

  const parcelaLabel = useMemo(() => {
    if (metodo !== 'cartao_credito' || parcelas <= 1 || valorACobrar <= 0) return null;
    return `${parcelas}${t('checkout.installmentOf')}${(valorACobrar / parcelas).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
  }, [metodo, parcelas, valorACobrar, t]);

  if (!alvoId || !data) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('checkout.noData')}
        action={<Button onClick={() => navigate('/agenda', { replace: true })}>{t('checkout.goAgenda')}</Button>}
      />
    );
  }

  const copiarPix = async () => {
    await copiarTexto(pixData?.payload ?? PIX_CODE, t('checkout.pixCopied'));
  };

  // Sem gateway real: em produção o cliente paga no atendimento (o agendamento
  // fica pendente de pagamento). Só em desenvolvimento, com
  // VITE_CHECKOUT_SIMULADO=true, dá para simular a tela de sucesso — sem gravar
  // nada no banco (o banco recusa "pago" vindo do navegador).
  const simuladoPermitido = import.meta.env.DEV && import.meta.env.VITE_CHECKOUT_SIMULADO === 'true';
  const semPagamentoOnline = () => {
    if (simuladoPermitido) {
      toast(t('checkout.simulatedDone'));
      goSuccess(tipo === 'sinal');
      return;
    }
    toast.error(t('checkout.unavailable'));
    if (successTo) {
      navigate(successTo, { replace: true, state: stateData.successState });
      return;
    }
    apagarSessao(CHAVE_RESERVA);
    const slugMatch = window.location.pathname.match(/\/c\/([^/]+)\//);
    const prefix = slugMatch ? `/c/${slugMatch[1]}` : '';
    navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: false, sinal: false } });
  };

  const confirmar = async () => {
    setLoading(true);
    // O resgate é feito antes de cobrar (o desconto entra no valor cobrado).
    // Se a cobrança falha, ele é desfeito: os pontos voltam e o cliente tenta
    // de novo (item 2.1). Repetir o mesmo resgate não gasta pontos de novo.
    let resgatou = false;
    const desfazerResgate = async () => {
      if (!resgatou) return;
      resgatou = false;
      try {
        if (appointmentId) await fidelidadeRepo.desfazerResgate(appointmentId);
      } catch (e) {
        // Fica aplicado; a próxima tentativa reaproveita o mesmo resgate: segue, mas fica registrado.
        captureError(e, { onde: 'checkout.desfazerResgate' });
      }
    };
    try {
      if (rewardId && clinicaId && userId && appointmentId) {
        await fidelidadeRepo.resgatar(clinicaId, userId, rewardId, appointmentId);
        resgatou = true;
      }

      if (gatewayAtivo) {
        const res = await pagamentosRepo.processPayment({
          ...(ehPacote ? { contratoId } : ehOrcamento ? { orcamentoId } : { appointmentId }),
          metodo,
          tipo: ehPacote ? 'total' : tipo,
          parcelas: metodo === 'cartao_credito' ? parcelas : 1,
        });

        if (!res.ok) {
          // Gateway não configurado → pagamento fica para o atendimento,
          // com o resgate já aplicado no agendamento.
          if (res.code === 'gateway_not_configured') {
            semPagamentoOnline();
            return;
          }
          await desfazerResgate();
          // Falta o CPF: pede aqui mesmo e tenta de novo.
          if (res.code === 'cpf_required') {
            setPedirCpf(true);
            return;
          }
          toast.error(humanizeError(res, t('checkout.payError')));
          return;
        }
        if (res.status === 'confirmado') {
          goSuccess(tipo === 'sinal');
          return;
        }
        // PIX pendente → mostra o QR real e aguarda o webhook confirmar.
        if (res.pix && res.transacaoId) {
          setPixData({ transacaoId: res.transacaoId, payload: res.pix.payload, qrBase64: res.pix.qrBase64 });
          toast(t('checkout.pixWaiting'));
          return;
        }
        // Cartão → abre a página do Asaas e aguarda o webhook confirmar.
        const link = linkPagamentoSeguro(res.linkPagamento);
        if (link && res.transacaoId) {
          setCartaoData({ transacaoId: res.transacaoId, link });
          abrirPagina(link);
          return;
        }
        await desfazerResgate();
        toast.error(t('checkout.payError'));
        return;
      }

      semPagamentoOnline();
    } catch (e) {
      await desfazerResgate();
      toast.error(humanizeError(e, t('checkout.payError')));
    } finally {
      setLoading(false);
    }
  };

  const trocarForma = async () => {
    if (!transacaoAguardando) return;
    setCancelando(true);
    try {
      const res = await pagamentosRepo.cancelarCobranca(transacaoAguardando);
      if (!res.ok) {
        toast.error(humanizeError(res, t('checkout.payError')));
        return;
      }
      setPixData(null);
      setCartaoData(null);
      // O desconto da recompensa volta a ser escolhido junto com a forma.
      if (rewardId && appointmentId) {
        await fidelidadeRepo.desfazerResgate(appointmentId).catch((e) => captureError(e, { onde: 'checkout.desfazerResgate' }));
      }
    } catch (e) {
      toast.error(humanizeError(e, t('checkout.payError')));
    } finally {
      setCancelando(false);
    }
  };

  // Reserva: desiste de pagar online e paga no atendimento. Uma cobrança já
  // gerada é cancelada no Asaas antes (e o resgate de pontos é desfeito); o
  // agendamento e o cupom continuam.
  const pagarNaClinica = async () => {
    setIndoParaClinica(true);
    try {
      if (transacaoAguardando) {
        const res = await pagamentosRepo.cancelarCobranca(transacaoAguardando);
        if (!res.ok) {
          toast.error(humanizeError(res, t('checkout.payError')));
          return;
        }
      }
      if (rewardId && appointmentId) {
        await fidelidadeRepo.desfazerResgate(appointmentId).catch((e) => captureError(e, { onde: 'checkout.desfazerResgate' }));
      }
      apagarSessao(CHAVE_RESERVA);
      toast.success(t('checkout.payAtClinicDone'));
      const slug = location.pathname.match(/^\/c\/([^/]+)\//)?.[1];
      navigate(`${slug ? `/c/${slug}` : ''}/sucesso-agendamento`, { replace: true, state: { paid: false, sinal: false } });
    } catch (e) {
      toast.error(humanizeError(e, t('checkout.payError')));
    } finally {
      setIndoParaClinica(false);
    }
  };

  const noFluxo = /^\/c\/[^/]+\/checkout/.test(window.location.pathname);
  // Na reserva avulsa o checkout vem depois da confirmação (agendamento já gravado):
  // os três traços cheios, com a legenda do pagamento.
  const passosFluxo = ehPacote ? ['contratar', 'pagamento', 'sessoes'] : ['horario', 'pagamento', 'confirmacao'];
  const passoAtual = ehPacote ? 'pagamento' : 'confirmacao';
  const textoBotao = metodo === 'pix' && !gatewayAtivo ? t('checkout.alreadyPaid') : t('checkout.payNow');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        {/* Passo 3 só quando vem do fluxo de reserva (/c/:slug/checkout); pagar depois pela agenda não é fluxo. */}
        {noFluxo && <FlowSteps<string> passos={passosFluxo} atual={passoAtual} legenda={t('etapas.pagamento')} />}
        {/* Na reserva não há voltar: o agendamento já existe e falta pagar. */}
        <PageHeader back={!reservaAvulsa} fit title={t('checkout.header')} className="mb-0" />
        {reservaAvulsa && <TravarSaida onBloqueou={() => toast(t('checkout.finishFirst'))} />}

        <div className="space-y-8 py-6">
          {/* Total */}
          <section className="rounded-2xl bg-bg-card p-5 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <span className="eyebrow-sm">{t('checkout.totalToPay')}</span>
              <span key={servicePrice} className="anim-swap num text-2xl font-bold text-primary">
                {servicePrice}
              </span>
            </div>
            {(cupom || rewardDiscount > 0 || parcelaLabel || (tipo === 'sinal' && precoComDesconto > 0)) && (
              <div className="mt-2 space-y-1 text-right text-sm text-ink-muted">
                {cupom && (
                  <p>
                    {t('cupomClinica.linhaDesconto', { codigo: cupom.codigo })}: <span className="num">-{moeda(cupom.desconto)}</span>
                  </p>
                )}
                {rewardDiscount > 0 && (
                  <p>
                    {t('registrarPagamento.discount')}: <span className="num">-{moeda(rewardDiscount)}</span> ({selectedReward?.titulo})
                  </p>
                )}
                {parcelaLabel && <p className="num">{parcelaLabel}</p>}
                {tipo === 'sinal' && precoComDesconto > 0 && (
                  <p>
                    {t('checkout.depositOf')} {pctSinal}% · {t('checkout.remainingOf')}{' '}
                    <span className="num">{moeda(precoComDesconto - valorACobrar)}</span> {t('checkout.atClinic')}
                  </p>
                )}
              </div>
            )}
          </section>

          {sinalExigido && <AvisoSinalExigido pct={pctSinal} ate={sinalExigidoAte} />}

          {/* Cupom da clínica: não soma com a recompensa */}
          {aceitaCupom && appointmentId && !cobrancaGerada && !rewardId && (
            <CampoCupom agendamentoId={appointmentId} onMudou={mudouCupom} soAplicado={!!stateData.cupomNaConfirmacao} />
          )}

          {/* Recompensa de fidelidade */}
          {rewards.length > 0 && !cobrancaGerada && !cupom && (
            <section>
              <p className="eyebrow">
                {saldo} {t('appCliente.fid.pts')}
              </p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('registrarPagamento.rewardLabel')}</h2>
              <select
                value={rewardId}
                onChange={(e) => setRewardId(e.target.value)}
                className="input-field mt-4"
                aria-label={t('registrarPagamento.rewardLabel')}
              >
                <option value="">{t('registrarPagamento.rewardNone')}</option>
                {rewards.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titulo} ({r.pontosCusto} {t('appCliente.fid.pts')})
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Sinal x total (quando a clínica permite) */}
          {permiteSinal && priceValue > 0 && !cobrancaGerada && (
            <section>
              <p className="eyebrow">{t('checkout.amountEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('checkout.howMuchNow')}</h2>
              <div role="radiogroup" aria-label={t('checkout.howMuchNow')} className="mt-4 grid grid-cols-2 gap-3">
                <ValorBtn
                  active={tipo === 'total'}
                  onClick={() => setTipo('total')}
                  title={t('checkout.fullAmount')}
                  subtitle={moeda(precoComDesconto)}
                />
                <ValorBtn
                  active={tipo === 'sinal'}
                  onClick={() => setTipo('sinal')}
                  title={`${t('checkout.deposit')} (${pctSinal}%)`}
                  subtitle={moeda(Math.round(precoComDesconto * pctSinal) / 100)}
                />
              </div>
            </section>
          )}

          {/* Forma de pagamento */}
          <section>
            <p className="eyebrow">{t('opcoesPagamento.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('checkout.methodTitle')}</h2>
            {aceitaPix && aceitaCartao && !cobrancaGerada && (
              <Tabs<Metodo>
                className="mt-4"
                value={metodo}
                onChange={setMetodo}
                items={[
                  { id: 'pix', label: t('formaPagamento.pix'), icon: <PixIcon className="h-4 w-4" /> },
                  { id: 'cartao_credito', label: t('checkout.card'), icon: <Cartao /> },
                ]}
              />
            )}

            <div className="mt-4 rounded-2xl bg-bg-card p-5 shadow-card">
              {pixData ? (
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-bg-card">
                    <img
                      loading="eager"
                      decoding="async"
                      src={`data:image/png;base64,${pixData.qrBase64}`}
                      alt={t('checkout.scanQr')}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                    <Spinner size="sm" className="text-primary" />
                    {t('checkout.pixWaiting')}
                  </p>

                  {/* Código copia e cola visível para o cliente conferir */}
                  <p className="eyebrow-sm mt-4 self-stretch text-left">{t('checkout.pixCode')}</p>
                  <div className="mt-1 max-h-24 w-full select-all overflow-auto break-all rounded-xl bg-bg p-3 text-left text-xs leading-relaxed text-ink-muted">
                    {pixData.payload}
                  </div>
                  <Button className="mt-3" leftIcon={<Copiar />} onClick={copiarPix}>
                    {t('checkout.copyPix')}
                  </Button>
                </div>
              ) : cartaoData ? (
                <div className="flex flex-col items-center text-center">
                  <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
                    <Spinner size="sm" className="text-primary" />
                    {t('checkout.pixWaiting')}
                  </p>
                  <p className="mt-2 text-sm text-ink-muted">{t('checkout.cardWaiting')}</p>
                  <Button
                    className="mt-4"
                    leftIcon={<ExternalLink className="h-4 w-4" />}
                    onClick={() => abrirPagina(cartaoData.link)}
                  >
                    {t('checkout.cardOpen')}
                  </Button>
                </div>
              ) : metodo === 'pix' ? (
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <PixIcon className="h-5 w-5" />
                  </span>
                  <p className="text-sm text-ink-muted">{t('checkout.pixHint')}</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                      <Cartao />
                    </span>
                    <p className="text-sm text-ink-muted">{t('checkout.cardHint')}</p>
                  </div>
                  <Field label={t('checkout.installments')}>
                    <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="input-field">
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x{valorACobrar > 0 ? ` ${t('checkout.of')} ${(valorACobrar / n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}
                          {n === 1 ? t('checkout.cashSuffix') : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
            </div>
            {cobrancaGerada && (
              <div className="mt-4 flex flex-col items-center gap-1 text-center">
                <Button variant="outline" loading={cancelando} onClick={trocarForma}>
                  {t('checkout.changeMethod')}
                </Button>
                <p className="text-xs text-ink-muted">{t('checkout.changeMethodHint')}</p>
              </div>
            )}
          </section>

          {/* Reserva: a única saída sem pagar online é combinar o pagamento na clínica. */}
          {reservaAvulsa && !sinalExigido && (
            <div className="flex flex-col items-center gap-1 text-center">
              <Button variant="text" leftIcon={<Building2 className="h-4 w-4" />} loading={indoParaClinica} onClick={pagarNaClinica}>
                {t('checkout.payAtClinic')}
              </Button>
              <p className="text-xs text-ink-muted">{t('checkout.payAtClinicHint')}</p>
            </div>
          )}
        </div>
      </div>

      {!pixData && !cartaoData && (
        <StickyActionBar stack>
          {/* Mesma largura da coluna do conteúdo. */}
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
            <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-muted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
              {gatewayAtivo ? t('checkout.secure') : simuladoPermitido ? t('checkout.simulated') : t('checkout.unavailable')}
            </p>
            <Button size="lg" className="w-full" loading={loading} onClick={confirmar}>
              {textoBotao}
            </Button>
          </div>
        </StickyActionBar>
      )}

      {pedirCpf && userId && (
        <CpfModal
          userId={userId}
          onDone={() => {
            setPedirCpf(false);
            void confirmar();
          }}
          onClose={() => setPedirCpf(false)}
        />
      )}
    </div>
  );
}

/**
 * Segura a cliente no checkout da reserva: o voltar do navegador e os links do
 * app ficam parados (com um aviso), menos a ida para o sucesso e para o login.
 * `useBlocker` só existe no roteador de dados; fora dele (testes) não trava.
 */
function TravarSaida({ onBloqueou }: { onBloqueou: () => void }) {
  return useContext(UNSAFE_DataRouterContext) ? <Bloqueio onBloqueou={onBloqueou} /> : null;
}

function Bloqueio({ onBloqueou }: { onBloqueou: () => void }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname &&
      !/\/sucesso-agendamento$/.test(nextLocation.pathname) &&
      !nextLocation.pathname.startsWith('/login'),
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    blocker.reset();
    onBloqueou();
  }, [blocker, onBloqueou]);
  return null;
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
