import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, CreditCard, ExternalLink, FileText, Lock, PartyPopper, Receipt } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { subscriptionsRepo, type TrocaPlanoResultado } from '@/repositories/subscriptions';
import { couponsRepo, type CupomValidacao } from '@/repositories/coupons';
import { useAuth } from '@/stores/auth';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import type { CicloCobranca, FormaAssinatura } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { ResultScreen } from '@/components/common/ResultScreen';
import { Loading } from '@/components/common/Loading';
import { PlanoCard } from '@/components/assinatura/PlanoCard';
import { Tabs } from '@/components/ui/Tabs';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { CpfCnpjCampo, PagarFaturaModal } from './PagamentoCampos';
import {
  CICLOS,
  MESES,
  cpfCnpjValido,
  cupomAntesDeAssinar,
  fmtData,
  onlyDigits,
  precoDe,
  totalCiclo,
  useAssinatura,
} from './assinaturaDados';
import { linkPagamentoSeguro } from '@/utils/linkPagamento';
import { humanizeError } from '@/lib/errors';

const Cartao = iconeSistema('cartao');

type Passo = 'plano' | 'pagamento' | 'revisao';

type Feito = {
  /** cartao: falta pagar a 1ª fatura na página do Asaas. forma: mudou a forma de pagamento. */
  tipo: 'troca' | 'cartao' | 'fatura' | 'forma';
  fatura?: { valor: number; vencimento: string; pixPayload: string | null; qrBase64?: string; url: string | null } | null;
  /** Troca de plano: na hora, upgrade (falta pagar a diferença) ou agendada. */
  troca?: TrocaPlanoResultado;
};

/**
 * Trocar ou escolher o plano, em passos (igual ao cadastro):
 *  - Plano: ciclo e plano.
 *  - Pagamento: só quando precisa (teste, cancelada, atrasada ou ao mudar a forma).
 *    Quem já paga e só troca de plano pula este passo.
 *  - Revisão: o que muda, quanto e quando. Depois, a tela de pronto.
 */
export default function AdminEscolherPlanoPage() {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const estado = (useLocation().state as { inicio?: 'pagamento' } | null) ?? null;
  const { data, isLoading } = useAssinatura(clinicaId);

  const assinatura = data?.assinatura ?? null;
  // Já paga (ativa com forma definida) e só troca de plano: sem passo de pagamento.
  const pagaHoje = assinatura?.status === 'ativa' && !!assinatura.formaPagamento;
  const mudarForma = estado?.inicio === 'pagamento';
  const soTroca = pagaHoje && !mudarForma;
  const passos: Passo[] = soTroca ? ['plano', 'revisao'] : ['plano', 'pagamento', 'revisao'];

  const [passo, setPasso] = useState<Passo>(mudarForma ? 'pagamento' : 'plano');
  const [ciclo, setCiclo] = useState<CicloCobranca>('anual');
  const [planoId, setPlanoId] = useState('');
  const [forma, setForma] = useState<FormaAssinatura>('cartao');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [parcelas, setParcelas] = useState(1);
  const [cupom, setCupom] = useState('');
  const [cupomInfo, setCupomInfo] = useState<CupomValidacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [validandoCupom, setValidandoCupom] = useState(false);
  const [feito, setFeito] = useState<Feito | null>(null);
  const [verPix, setVerPix] = useState(false);

  // Começa no plano e no ciclo atuais (ou no do meio, para quem ainda não escolheu).
  useEffect(() => {
    if (!data || planoId) return;
    const a = data.assinatura;
    setPlanoId(a?.planoId || data.planos[Math.min(1, data.planos.length - 1)]?.id || '');
    if (a?.ciclo) setCiclo(a.ciclo);
    if (a?.formaPagamento) setForma(a.formaPagamento);
  }, [data, planoId]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [passo]);

  // O cupom depende do plano e do ciclo: trocou, valida de novo.
  useEffect(() => {
    setCupomInfo(null);
  }, [planoId, ciclo]);

  // Na revisão da troca, o servidor diz como ela acontece: na hora, upgrade com
  // a diferença proporcional, ou agendada para o fim do período pago (item 1.5).
  const [previa, setPrevia] = useState<TrocaPlanoResultado | null>(null);
  const trocaDePlano = soTroca || (pagaHoje && mudarForma);
  useEffect(() => {
    setPrevia(null);
    if (passo !== 'revisao' || !trocaDePlano || !clinicaId || !planoId) return;
    if (assinatura && planoId === assinatura.planoId && ciclo === assinatura.ciclo) return;
    let ativo = true;
    subscriptionsRepo
      .previewChange(clinicaId, planoId, ciclo)
      .then((r) => ativo && setPrevia(r))
      .catch((e) => ativo && setPrevia({ ok: false, message: humanizeError(e) }));
    return () => {
      ativo = false;
    };
  }, [passo, trocaDePlano, clinicaId, planoId, ciclo, assinatura]);

  const planos = useMemo(() => data?.planos ?? [], [data]);
  const precos = data?.precos ?? [];
  const plano = planos.find((p) => p.id === planoId);
  const preco = precoDe(precos, planoId, ciclo);
  const total = preco ? totalCiclo(preco.precoMensal, ciclo) : null;
  const desconto =
    cupomInfo?.ok && total != null
      ? cupomInfo.tipo === 'percentual'
        ? Math.round(total * (Number(cupomInfo.valor) / 100) * 100) / 100
        : Math.min(Number(cupomInfo.valor), total)
      : 0;
  const trialFuturo = assinatura?.status === 'trial' && !!assinatura.trialAte && new Date(assinatura.trialAte).getTime() > Date.now();
  // No teste grátis nada é cobrado agora, e a assinatura fica recorrente: não há o que parcelar.
  const maxParcelas = forma === 'cartao' && ciclo !== 'mensal' && !trialFuturo ? MESES[ciclo] : 1;
  const parcelasSel = Math.min(parcelas, maxParcelas);
  const mesmoPlano = !!assinatura && planoId === assinatura.planoId && ciclo === assinatura.ciclo;
  const data_ = (iso: string | null) => fmtData(iso, lang);
  const cicloNome = (c: CicloCobranca) => t(`assinatura.cycle.${c}`);

  if (!clinicaId) return null;
  if (isLoading || !data) return <Loading />;

  // ---------- quando vale e quando cobra ----------
  const quandoTroca = (): string => {
    if (!previa) return t('assinar.whenCalculating');
    if (!previa.ok) return previa.message ?? t('assinatura.error');
    if (previa.tipo === 'upgrade') {
      return t('assinar.whenUpgrade', { valor: moeda(previa.diferenca ?? 0), data: data_(previa.ate ?? null) });
    }
    if (previa.tipo === 'agendada') return t('assinar.whenScheduled', { data: data_(previa.em ?? null) });
    return t('assinar.whenChangeNow', { data: data_(assinatura!.proximoVencimento) });
  };
  const quando: string = soTroca
    ? quandoTroca()
    : pagaHoje && mudarForma
      ? forma === 'cartao'
        ? t('assinar.doneMethodCardBody')
        : t('assinar.doneMethodInvoiceBody', { forma: t(`assinatura.forma.${forma}`) })
      : forma === 'cartao'
      ? trialFuturo
        ? t('assinar.whenTrialCard', { data: data_(assinatura!.trialAte) })
        : parcelasSel > 1
          ? t('assinar.whenParcelado', { n: parcelasSel })
          : t('assinar.whenCardNow')
      : t('assinar.whenInvoice');

  // ---------- navegação ----------
  const idx = passos.indexOf(passo);
  const voltar = () => {
    setErro(null);
    if (idx <= 0 || (mudarForma && passo === 'pagamento')) navigate('/admin/assinatura');
    else setPasso(passos[idx - 1]);
  };
  const continuar = () => {
    setErro(null);
    if (passo === 'plano') {
      if (!planoId) return setErro(t('assinar.errPickPlan'));
      if (soTroca && mesmoPlano) return setErro(t('assinar.errSamePlan'));
    }
    if (passo === 'pagamento') {
      // Mudar a forma de uma assinatura já paga não pede o CPF/CNPJ de novo.
      if (!(pagaHoje && mudarForma) && !cpfCnpjValido(cpfCnpj)) return setErro(t('assinar.errCpf'));
    }
    setPasso(passos[idx + 1]);
  };

  const aplicarCupom = async (): Promise<CupomValidacao | null> => {
    const code = cupom.trim();
    if (!code) {
      setCupomInfo(null);
      return null;
    }
    setValidandoCupom(true);
    try {
      const r = await couponsRepo.validar(code, planoId, ciclo);
      setCupomInfo(r);
      if (r.ok) toast.success(t('assinar.couponOk'));
      return r;
    } finally {
      setValidandoCupom(false);
    }
  };

  const erroDoServidor = (res: { code?: string; message?: string }) =>
    toast.error(res.code === 'platform_not_configured' ? t('assinatura.notConfigured') : humanizeError(res, t('assinatura.error')));

  const confirmar = async () => {
    // Cupom digitado e não aplicado: valida antes; recusado, não assina (item 2.18).
    if (!soTroca && !(pagaHoje && mudarForma)) {
      let acao = cupomAntesDeAssinar(cupom, cupomInfo);
      if (acao === 'validar') {
        const r = await aplicarCupom();
        acao = cupomAntesDeAssinar(cupom, r);
      }
      if (acao === 'parar') {
        toast.error(t('assinar.couponFix'));
        return;
      }
    }
    setEnviando(true);
    try {
      if (soTroca) {
        const res = await subscriptionsRepo.changePlan(clinicaId, planoId, ciclo);
        if (!res.ok) return erroDoServidor(res);
        setFeito({ tipo: 'troca', troca: res });
      } else if (pagaHoje && mudarForma) {
        // Já paga e muda a forma: a recorrência no Asaas muda de forma (sem
        // cobrar de novo) e o plano troca se mudou. No cartão, a próxima fatura
        // é paga na página do Asaas e o cartão fica salvo (item 2.14).
        if (forma !== assinatura?.formaPagamento) {
          const res = await subscriptionsRepo.changePaymentMethod(clinicaId, forma);
          if (!res.ok) return erroDoServidor(res);
        }
        if (!mesmoPlano) {
          const r2 = await subscriptionsRepo.changePlan(clinicaId, planoId, ciclo);
          if (!r2.ok) return erroDoServidor(r2);
          // Upgrade ou troca agendada: a tela final explica o que falta.
          if (r2.tipo === 'upgrade' || r2.tipo === 'agendada') {
            setFeito({ tipo: 'troca', troca: r2 });
            queryClient.invalidateQueries({ queryKey: ['admin', 'assinatura', clinicaId] });
            return;
          }
        }
        setFeito({ tipo: 'forma' });
      } else {
        const res = await subscriptionsRepo.createSubscription({
          clinicaId,
          planoId,
          ciclo,
          forma,
          cpfCnpj: onlyDigits(cpfCnpj),
          parcelas: forma === 'cartao' && ciclo !== 'mensal' ? parcelasSel : 1,
          cupom: cupom.trim() || undefined,
        });
        if (!res.ok) return erroDoServidor(res);
        setFeito({ tipo: forma === 'cartao' ? 'cartao' : 'fatura', fatura: res.fatura ?? null });
      }
      queryClient.invalidateQueries({ queryKey: ['admin', 'assinatura', clinicaId] });
    } catch (e) {
      toast.error(humanizeError(e, t('assinatura.error')));
    } finally {
      setEnviando(false);
    }
  };

  // ---------- pronto ----------
  if (feito) {
    const nomeCompleto = `${plano?.nome ?? ''} ${cicloNome(ciclo)}`;
    const sair = () => navigate('/admin/assinatura');
    const troca = feito.tipo === 'troca' ? feito.troca : undefined;
    const urlDiferenca = troca?.tipo === 'upgrade' ? troca.fatura?.url ?? null : null;
    // Cartão: a 1ª fatura é paga na página do Asaas. No teste grátis ela só
    // vence no fim do teste e chega por e-mail; não precisa pagar agora.
    const urlCartao = feito.tipo === 'cartao' && !trialFuturo ? linkPagamentoSeguro(feito.fatura?.url ?? null) : null;
    return (
      <>
        <ResultScreen
          icon={feito.tipo === 'fatura' || urlCartao ? <Receipt className="h-8 w-8" /> : <PartyPopper className="h-8 w-8" />}
          title={
            feito.tipo === 'troca'
              ? troca?.tipo === 'upgrade'
                ? t('assinar.doneUpgrade')
                : troca?.tipo === 'agendada'
                  ? t('assinar.doneScheduled')
                  : t('assinar.doneChange')
              : feito.tipo === 'forma'
                ? t('assinar.doneMethod')
                : feito.tipo === 'cartao'
                  ? urlCartao
                    ? t('assinar.doneCardPay')
                    : t('assinar.doneCard')
                  : t('assinar.doneInvoice')
          }
          badge={nomeCompleto}
          description={
            feito.tipo === 'troca'
              ? troca?.tipo === 'upgrade'
                ? t('assinar.doneUpgradeBody', {
                    valor: moeda(troca.diferenca ?? 0),
                    data: data_(troca.fatura?.vencimento ?? null),
                  })
                : troca?.tipo === 'agendada'
                  ? t('assinar.doneScheduledBody', {
                      data: data_(troca.em ?? null),
                      valor: moeda(troca.valor ?? total ?? 0),
                    })
                  : t('assinar.doneChangeBody', { data: data_(assinatura!.proximoVencimento), valor: total != null ? moeda(total) : '' })
              : feito.tipo === 'forma'
                ? forma === 'cartao'
                  ? t('assinar.doneMethodCardBody')
                  : t('assinar.doneMethodInvoiceBody', { forma: t(`assinatura.forma.${forma}`) })
                : feito.tipo === 'cartao'
                  ? urlCartao
                    ? t('assinar.doneCardPayBody')
                    : quando
                  : t('assinar.doneInvoiceBody')
          }
          primary={
            urlDiferenca ? (
              <Button size="lg" className="w-full" onClick={() => window.open(urlDiferenca, '_blank', 'noopener')}>
                {t('assinar.payDifference')}
              </Button>
            ) : urlCartao ? (
              <Button
                size="lg"
                className="w-full"
                rightIcon={<ExternalLink className="h-4 w-4" />}
                onClick={() => window.open(urlCartao, '_blank', 'noopener')}
              >
                {t('assinar.payWithCard')}
              </Button>
            ) : feito.tipo === 'fatura' && feito.fatura && (feito.fatura.pixPayload || feito.fatura.url) ? (
              <Button size="lg" className="w-full" onClick={() => setVerPix(true)}>
                {t('assinar.payNow')}
              </Button>
            ) : (
              <Button size="lg" className="w-full" onClick={sair}>
                {t('assinar.backToSub')}
              </Button>
            )
          }
          secondary={
            feito.tipo === 'fatura' || urlDiferenca || urlCartao ? (
              <Button variant="text" size="lg" className="w-full" onClick={sair}>
                {t('assinar.payLater')}
              </Button>
            ) : undefined
          }
          onClose={sair}
        />
        <PagarFaturaModal
          fatura={
            verPix && feito.fatura
              ? { valor: feito.fatura.valor, vencimento: feito.fatura.vencimento, pixPayload: feito.fatura.pixPayload, urlFatura: feito.fatura.url }
              : null
          }
          qrBase64={feito.fatura?.qrBase64}
          onClose={() => setVerPix(false)}
        />
      </>
    );
  }

  const titulo = soTroca || mudarForma ? t('assinar.flowTitleChange') : t('assinar.flowTitleChoose');

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <FlowSteps passos={passos} atual={passo} />
        <PageHeader back={voltar} fit title={titulo} />

        {/* ---------- Plano ---------- */}
        {passo === 'plano' && (
          <section className="anim-page">
            <Titulo eyebrow={t('assinar.stepPlanEyebrow')} title={t('assinar.stepPlanTitle')} sub={soTroca ? t('assinar.stepPlanSubChange') : t('assinar.stepPlanSub')} />
            <div className="max-w-md">
              <Tabs items={CICLOS.map((c) => ({ id: c, label: cicloNome(c) }))} value={ciclo} onChange={setCiclo} />
              <p className="mt-2 text-xs text-ink-muted">{t('cadastroClinica.annualHint')}</p>
            </div>
            {/* Celular: um embaixo do outro. Computador: as opções lado a lado (até 3 por linha). */}
            <div
              role="radiogroup"
              aria-label={t('assinar.stepPlanTitle')}
              className={cn('anim-stagger mt-6 grid gap-5 md:grid-cols-2', planos.length >= 3 && 'lg:grid-cols-3')}
            >
              {planos.map((p, i) => {
                const pr = precoDe(precos, p.id, ciclo);
                return (
                  <PlanoCard
                    key={p.id}
                    plano={p}
                    cycle={ciclo}
                    price={{ mensal: pr?.precoMensal ?? p.precoMensal, original: pr?.precoMensalOriginal ?? null }}
                    selected={planoId === p.id}
                    atual={assinatura?.planoId === p.id && assinatura.status !== 'trial'}
                    coluna
                    destaque={planos.length >= 3 && i === Math.floor(planos.length / 2) ? t('landing.plans.popular') : undefined}
                    onSelect={() => {
                      setPlanoId(p.id);
                      setErro(null);
                    }}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* ---------- Pagamento ---------- */}
        {passo === 'pagamento' && (
          <section className="anim-page flex max-w-2xl flex-col gap-8">
            <div>
              <Titulo eyebrow={t('assinar.stepPayEyebrow')} title={t('assinar.stepPayTitle')} sub={t('assinar.stepPaySub')} />
              <div role="radiogroup" aria-label={t('assinar.stepPayTitle')} className="grid gap-3">
                <OpcaoForma ativo={forma === 'cartao'} onClick={() => setForma('cartao')} icone={<Cartao />} titulo={t('assinatura.forma.cartao')} texto={t('assinar.cardDesc')} selo={t('assinar.recommended')} />
                <OpcaoForma ativo={forma === 'pix'} onClick={() => setForma('pix')} icone={<PixIcon />} titulo={t('assinatura.forma.pix')} texto={t('assinar.pixDesc')} />
                <OpcaoForma ativo={forma === 'boleto'} onClick={() => setForma('boleto')} icone={<FileText />} titulo={t('assinatura.forma.boleto')} texto={t('assinar.boletoDesc')} />
              </div>
            </div>

            <div>
              <Titulo eyebrow={t('assinar.stepDataEyebrow')} title={t('assinar.payerTitle')} />
              <div className="rounded-2xl bg-bg-card p-4 shadow-card">
                {!(pagaHoje && mudarForma) && <CpfCnpjCampo cpfCnpj={cpfCnpj} onCpfCnpj={setCpfCnpj} />}
                {forma === 'cartao' && (
                  <p className={cn('flex items-start gap-2 text-sm text-ink-muted', !(pagaHoje && mudarForma) && 'mt-4')}>
                    <CreditCard className="mt-0.5 h-4 w-4 shrink-0" /> {t('assinar.cardOnAsaas')}
                  </p>
                )}
                {pagaHoje && mudarForma && forma !== 'cartao' && (
                  <p className="text-sm text-ink-muted">{t('assinar.manualBody')}</p>
                )}
                {maxParcelas > 1 && total != null && !(pagaHoje && mudarForma) && (
                  <div className="mt-4">
                    <label className="label" htmlFor="parcelas">{t('assinar.installments')}</label>
                    <select id="parcelas" className="input-field" value={parcelasSel} onChange={(e) => setParcelas(parseInt(e.target.value, 10))}>
                      {Array.from({ length: maxParcelas }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n === 1
                            ? t('assinar.installmentOne', { valor: moeda(total) })
                            : t('assinar.installmentN', { n, valor: moeda(Math.round((total / n) * 100) / 100) })}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className="mt-4 flex items-center gap-2 text-xs text-ink-muted">
                <Lock className="h-4 w-4 shrink-0" /> {t('assinatura.secureNote')}
              </p>
            </div>
          </section>
        )}

        {/* ---------- Revisão ---------- */}
        {passo === 'revisao' && (
          <section className="anim-page flex max-w-2xl flex-col gap-8">
            <div>
              <Titulo eyebrow={t('assinar.stepReviewEyebrow')} title={t('assinar.stepReviewTitle')} />
              <dl className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {soTroca && assinatura && (
                  <Linha rotulo={t('assinar.from')} valor={`${data.planos.find((p) => p.id === assinatura.planoId)?.nome ?? assinatura.planoNome ?? ''} ${assinatura.ciclo ? cicloNome(assinatura.ciclo) : ''}`} />
                )}
                <Linha rotulo={soTroca ? t('assinar.to') : t('assinatura.plan')} valor={`${plano?.nome ?? ''} ${cicloNome(ciclo)}`} destaque />
                {preco && <Linha rotulo={t('assinar.monthly')} valor={`${moeda(preco.precoMensal)}${t('assinatura.perMonth')}`} />}
                {ciclo !== 'mensal' && total != null && (
                  <Linha rotulo={ciclo === 'anual' ? t('assinar.perYear') : t('assinar.perSemester')} valor={moeda(total)} />
                )}
                {soTroca && previa?.ok && previa.tipo === 'upgrade' && (
                  <Linha rotulo={t('assinar.payNowDifference')} valor={moeda(previa.diferenca ?? 0)} destaque />
                )}
                {!soTroca && (
                  <Linha
                    rotulo={t('assinar.payMethod')}
                    valor={
                      forma === 'cartao' && parcelasSel > 1 && !(pagaHoje && mudarForma)
                        ? `${t('assinatura.forma.cartao')} · ${parcelasSel}x`
                        : t(`assinatura.forma.${forma}`)
                    }
                  />
                )}
                {desconto > 0 && total != null && cupomInfo?.ok && (
                  <Linha
                    rotulo={t('assinar.couponLine', { codigo: cupom.trim() })}
                    valor={`−${moeda(desconto)} ${
                      cupomInfo.duracao == null
                        ? t('assinar.couponAll')
                        : cupomInfo.duracao === 1
                          ? t('assinar.couponFirst')
                          : t('assinar.couponFirstN', { n: cupomInfo.duracao })
                    }`}
                  />
                )}
              </dl>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-accent/30 bg-accent/10 p-4">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" />
              <div className="min-w-0">
                <p className="font-semibold text-primary">{t('assinar.whenTitle')}</p>
                <p className="text-sm text-ink">{quando}</p>
                <p className="mt-1 text-sm text-ink-muted">{t('assinar.noLockIn')}</p>
              </div>
            </div>

            {!soTroca && !(pagaHoje && mudarForma) && (
              <div>
                <div className="flex items-end gap-3">
                  <Input
                    className="flex-1"
                    label={t('assinar.coupon')}
                    value={cupom}
                    onChange={(e) => {
                      setCupom(e.target.value.toUpperCase());
                      setCupomInfo(null);
                    }}
                    placeholder="BEMVINDO10"
                    error={
                      cupomInfo && !cupomInfo.ok
                        ? cupomInfo.motivo === 'plano'
                          ? t('assinar.couponWrongPlan')
                          : cupomInfo.motivo === 'ciclo'
                            ? t('assinar.couponWrongCycle')
                            : cupomInfo.motivo === 'muitas_tentativas'
                              ? t('assinar.couponTooMany')
                              : cupomInfo.motivo === 'erro'
                                ? t('assinar.couponNetError')
                                : t('assinar.couponBad')
                        : undefined
                    }
                  />
                  <Button variant="outline" onClick={aplicarCupom} loading={validandoCupom} className={cn(cupomInfo && !cupomInfo.ok && 'mb-6')}>
                    {t('assinar.apply')}
                  </Button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      <StickyActionBar>
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          {erro && (
            <p role="alert" className="text-center text-sm font-semibold text-status-error sm:mr-auto sm:text-left">
              {erro}
            </p>
          )}
          {passo === 'plano' && plano && preco && !erro && (
            <p key={`${planoId}-${ciclo}`} className="anim-swap text-center text-sm font-semibold text-primary sm:mr-auto sm:text-left">
              {t('assinar.selectedLine', { plano: plano.nome, ciclo: cicloNome(ciclo), preco: moeda(preco.precoMensal) })}
            </p>
          )}
          {passo === 'revisao' ? (
            <Button
              size="lg"
              className="w-full sm:w-auto sm:min-w-[14rem]"
              onClick={confirmar}
              loading={enviando}
              disabled={soTroca && !previa?.ok}
            >
              {soTroca
                ? t('assinar.confirmChange')
                : pagaHoje && mudarForma
                  ? t('assinar.confirmMethod')
                  : forma === 'cartao'
                    ? t('assinar.confirmSubscribe')
                    : forma === 'pix'
                    ? t('assinar.confirmPix')
                    : t('assinar.confirmBoleto')}
            </Button>
          ) : (
            <Button size="lg" className="w-full sm:w-auto sm:min-w-[14rem]" onClick={continuar}>
              {t('cadastroClinica.continue')}
            </Button>
          )}
        </div>
      </StickyActionBar>
    </div>
  );
}

function Titulo({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{title}</h2>
      {sub && <p className="mt-1 text-sm text-ink-muted">{sub}</p>}
    </div>
  );
}

function OpcaoForma({
  ativo,
  onClick,
  icone,
  titulo,
  texto,
  selo,
}: {
  ativo: boolean;
  onClick: () => void;
  icone: ReactNode;
  titulo: string;
  texto: string;
  selo?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      className={cn(
        'press flex w-full items-start gap-3 rounded-2xl border bg-bg-card p-4 text-left shadow-card transition-colors duration-fast',
        ativo ? 'border-primary ring-[3px] ring-primary/15' : 'border-divider hover:border-primary/40',
      )}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-primary">{titulo}</span>
          {selo && <span className="badge bg-accent/15 text-accent-ink">{selo}</span>}
        </span>
        <span className="block text-sm text-ink-muted">{texto}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          'mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
          ativo ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card',
        )}
      >
        {ativo && <Check className="h-3 w-3" />}
      </span>
    </button>
  );
}

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="meta-label">{rotulo}</dt>
      <dd className={cn('num text-right', destaque ? 'font-display text-lg font-bold text-primary' : 'font-semibold text-ink')}>{valor}</dd>
    </div>
  );
}
