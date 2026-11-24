import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowRight,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Lock,
  MoreVertical,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { paymentMethodsRepo } from '@/repositories/paymentMethods';
import { couponsRepo } from '@/repositories/coupons';
import { useAuth } from '@/stores/auth';
import { currency, phoneMask } from '@/utils/format';
import { useT } from '@/i18n';
import type {
  AssinaturaFaturaModel,
  AssinaturaModel,
  CicloCobranca,
  FormaAssinatura,
  FormaPagamentoModel,
  PlanoModel,
  PlanoPrecoCicloModel,
} from '@/types/models';
import { ASSINATURA_CSS } from './assinaturaStyles';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { COLOR_WARNING, COLOR_WARNING_LIGHT } from '@/theme/tokens';

const CICLOS: CicloCobranca[] = ['mensal', 'semestral', 'anual'];
const MESES: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };
const cycleName = (c: CicloCobranca) => ({ mensal: 'Mensal', semestral: 'Semestral', anual: 'Anual' }[c]);

const onlyDigits = (s: string) => s.replace(/\D/g, '');
const cpfCnpjMask = (v: string) => {
  const d = onlyDigits(v).slice(0, 14);
  return d.length <= 11
    ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4').replace(/[.-]$/, '')
    : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, '$1.$2.$3/$4-$5').replace(/[./-]$/, '');
};
const maskCard = (v: string) => onlyDigits(v).slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ').trim();
const maskExpiry = (v: string) => {
  const d = onlyDigits(v).slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}/${d.slice(2)}`;
};
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Sem data');
const BRANDS: Record<string, string> = { VISA: 'Visa', MASTERCARD: 'Mastercard', ELO: 'Elo', AMEX: 'Amex', AMERICAN_EXPRESS: 'Amex', DINERS: 'Diners', HIPERCARD: 'Hipercard', DISCOVER: 'Discover', JCB: 'JCB' };
const brandLabel = (b: string | null) => {
  if (!b || b.toUpperCase() === 'UNKNOWN') return 'Cartão';
  return BRANDS[b.toUpperCase()] ?? b.charAt(0).toUpperCase() + b.slice(1).toLowerCase();
};

const KEBAB_ITEM: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '12px 16px',
  background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 13.5, fontWeight: 600,
  color: 'var(--ink)', textAlign: 'left',
};

export default function AdminAssinaturaPage() {
  const t = useT();
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const preset = (useLocation().state as { planoId?: string; ciclo?: CicloCobranca } | null) ?? null;

  const [loading, setLoading] = useState(true);
  const [assinatura, setAssinatura] = useState<AssinaturaModel | null>(null);
  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [precos, setPrecos] = useState<PlanoPrecoCicloModel[]>([]);
  const [faturas, setFaturas] = useState<AssinaturaFaturaModel[]>([]);
  const [formas, setFormas] = useState<FormaPagamentoModel[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);

  // Form (alterar plano + forma de pagamento)
  const [planoId, setPlanoId] = useState(preset?.planoId ?? '');
  const [ciclo, setCiclo] = useState<CicloCobranca>(preset?.ciclo ?? 'anual');
  const [forma, setForma] = useState<FormaAssinatura>('cartao');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardPhone, setCardPhone] = useState('');
  const [parcelas, setParcelas] = useState(1);
  const [trocarForma, setTrocarForma] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pix, setPix] = useState<{ payload: string | null; qrBase64?: string; url: string | null } | null>(null);
  const [cupomCodigo, setCupomCodigo] = useState('');
  const [cupomInfo, setCupomInfo] = useState<{ ok: boolean; tipo?: string; valor?: number; motivo?: string } | null>(null);

  const reload = () => {
    if (!clinicaId) return;
    setLoading(true);
    Promise.all([
      subscriptionsRepo.getByClinica(clinicaId),
      subscriptionsRepo.listAtivos(),
      subscriptionsRepo.listPrecosCiclo(),
      subscriptionsRepo.listFaturas(clinicaId).catch(() => []),
      paymentMethodsRepo.list(clinicaId).catch(() => [] as FormaPagamentoModel[]),
    ])
      .then(([a, ps, pc, fs, fp]) => {
        setAssinatura(a);
        setPlanos(ps);
        setPrecos(pc);
        setFaturas(fs);
        setFormas(fp);
        setPlanoId((prev) => prev || a?.planoId || ps[0]?.id || '');
        if (!preset?.ciclo && a?.ciclo) setCiclo(a.ciclo);
        if (a?.formaPagamento) setForma(a.formaPagamento);
      })
      .catch((e) => toast.error(e?.message ?? t('common.loadError')))
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, [clinicaId]);

  const precoDe = (pid: string, c: CicloCobranca) => precos.find((p) => p.planoId === pid && p.ciclo === c)?.precoMensal ?? null;
  // Plano atual pode estar desativado (fora de `planos`); nesse caso o nome vem da própria assinatura.
  const planoNome = (pid: string) =>
    planos.find((p) => p.id === pid)?.nome ??
    (pid === assinatura?.planoId ? assinatura?.planoNome : undefined) ??
    'atual';

  const precoMensal = precoDe(planoId, ciclo);
  const total = precoMensal != null ? Math.round(precoMensal * MESES[ciclo] * 100) / 100 : null;

  // Preview do cupom (desconto na 1ª cobrança).
  const descontoPreview =
    cupomInfo?.ok && total != null
      ? cupomInfo.tipo === 'percentual'
        ? Math.round(total * (Number(cupomInfo.valor) / 100) * 100) / 100
        : Math.min(Number(cupomInfo.valor), total)
      : 0;
  const totalComDesconto = total != null ? Math.round((total - descontoPreview) * 100) / 100 : null;

  // Parcelamento: só cartão em ciclo semestral/anual (até o nº de meses do ciclo).
  const maxParcelas = forma === 'cartao' && ciclo !== 'mensal' ? MESES[ciclo] : 1;
  const parcelasSel = Math.min(parcelas, maxParcelas);

  // Já existe forma de pagamento cadastrada? Então mostra a lista + botão de
  // adicionar; só exibe o formulário ao clicar em "Cadastrar nova forma".
  const temForma = formas.length > 0 || !!assinatura?.cardLast4 || !!assinatura?.formaPagamento;
  const mostrarForm = !temForma || trocarForma;

  // Dados do plano atual (hero)
  const curCiclo = assinatura?.ciclo ?? 'mensal';
  const curPreco = assinatura ? precoDe(assinatura.planoId, curCiclo) : null;
  const curTotal = curPreco != null ? Math.round(curPreco * MESES[curCiclo] * 100) / 100 : null;

  const changed = useMemo(
    () => !(assinatura && planoId === assinatura.planoId && ciclo === assinatura.ciclo && forma === assinatura.formaPagamento),
    [assinatura, planoId, ciclo, forma],
  );
  // Troca de plano (assinatura ativa): só plano/ciclo mudam, sem mexer no cartão.
  const planoCicloChanged = !!assinatura && (planoId !== assinatura.planoId || ciclo !== assinatura.ciclo);

  const cartaoValido =
    onlyDigits(cardNumber).length >= 13 &&
    cardName.trim().length >= 3 &&
    onlyDigits(cardExpiry).length === 4 &&
    onlyDigits(cardCvv).length >= 3 &&
    onlyDigits(cardPhone).length >= 10;
  const cpfValido = onlyDigits(cpfCnpj).length === 11 || onlyDigits(cpfCnpj).length === 14;
  const podeAtualizar = !!planoId && (changed || trocarForma) && cpfValido && (forma !== 'cartao' || cartaoValido);

  const atualizar = async () => {
    if (!clinicaId || !podeAtualizar) return;
    setSaving(true);
    setPix(null);
    try {
      const res = await subscriptionsRepo.createSubscription({
        clinicaId,
        planoId,
        ciclo,
        forma,
        cpfCnpj: onlyDigits(cpfCnpj),
        holderPhone: onlyDigits(cardPhone) || undefined,
        parcelas: forma === 'cartao' && ciclo !== 'mensal' ? parcelasSel : 1,
        cupom: cupomInfo?.ok ? cupomCodigo.trim() : undefined,
        card:
          forma === 'cartao'
            ? { holderName: cardName.trim(), number: onlyDigits(cardNumber), expiryMonth: onlyDigits(cardExpiry).slice(0, 2), expiryYear: '20' + onlyDigits(cardExpiry).slice(2, 4), ccv: cardCvv }
            : undefined,
      });
      if (!res.ok) {
        toast.error(res.code === 'platform_not_configured' ? t('sub.notConfigured') : res.message ?? t('sub.error'));
        return;
      }
      if (forma === 'cartao') toast.success(t('sub.cardActive'));
      else if (res.fatura) {
        setPix({ payload: res.fatura.pixPayload, qrBase64: res.fatura.qrBase64, url: res.fatura.url });
        toast.success(t('sub.invoiceGenerated'));
      } else toast.success(t('sub.created'));
      setTrocarForma(false);
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t('sub.error'));
    } finally {
      setSaving(false);
    }
  };

  // Troca de plano SEM proração — vale a partir do próximo vencimento (assinatura ativa).
  const trocarPlano = async () => {
    if (!clinicaId || !planoCicloChanged) return;
    setSaving(true);
    try {
      const res = await subscriptionsRepo.changePlan(clinicaId, planoId, ciclo);
      if (!res.ok) {
        toast.error(res.code === 'platform_not_configured' ? t('sub.notConfigured') : res.message ?? t('sub.error'));
        return;
      }
      toast.success('Plano alterado. A troca vale a partir do próximo vencimento.');
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t('sub.error'));
    } finally {
      setSaving(false);
    }
  };

  // Cancela a assinatura — acesso mantido até o fim do período pago.
  const cancelar = async () => {
    if (!clinicaId) return;
    const ok = await confirmar({
      variant: 'danger',
      title: 'Cancelar a assinatura?',
      message: 'Você mantém o acesso até o fim do período já pago.',
      cancelLabel: 'Manter',
      confirmLabel: 'Cancelar assinatura',
    });
    if (!ok) return;
    try {
      const res = await subscriptionsRepo.cancel(clinicaId);
      if (!res.ok) {
        toast.error(res.message ?? t('sub.error'));
        return;
      }
      toast.success(res.acessoAte ? `Assinatura cancelada. Acesso até ${fmtDate(res.acessoAte)}.` : 'Assinatura cancelada.');
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t('sub.error'));
    }
  };

  // Valida o cupom (preview) — o desconto real é aplicado no servidor ao assinar.
  const aplicarCupom = async () => {
    const code = cupomCodigo.trim();
    if (!code) { setCupomInfo(null); return; }
    const r = await couponsRepo.validar(code);
    setCupomInfo(r as any);
    if (r.ok) toast.success('Cupom aplicado'); else toast.error('Cupom inválido ou expirado');
  };

  const copiarPix = async () => {
    if (!pix?.payload) return;
    try {
      await navigator.clipboard.writeText(pix.payload);
      toast.success(t('chk.pixCopied'));
    } catch {
      toast.error(t('chk.copyError'));
    }
  };

  // Cadastra um NOVO cartão (tokeniza no Asaas) sem recriar a assinatura.
  const salvarForma = async () => {
    if (!clinicaId || !cartaoValido) return;
    setSaving(true);
    try {
      const res = await paymentMethodsRepo.add({
        clinicaId,
        card: { holderName: cardName.trim(), number: onlyDigits(cardNumber), expiryMonth: onlyDigits(cardExpiry).slice(0, 2), expiryYear: '20' + onlyDigits(cardExpiry).slice(2, 4), ccv: cardCvv },
        cpfCnpj: onlyDigits(cpfCnpj),
        holderPhone: onlyDigits(cardPhone) || undefined,
        principal: true,
      });
      if (!res.ok) {
        toast.error(
          res.code === 'card_exists'
            ? 'Cartão já cadastrado. Inative ou exclua o meio de pagamento atual para cadastrar um novo.'
            : res.code === 'platform_not_configured'
              ? t('sub.notConfigured')
              : res.message ?? t('sub.error'),
        );
        return;
      }
      toast.success('Cartão cadastrado');
      setTrocarForma(false);
      setCardNumber(''); setCardName(''); setCardExpiry(''); setCardCvv(''); setCardPhone('');
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t('sub.error'));
    } finally {
      setSaving(false);
    }
  };

  // Ações do menu de um cartão salvo (tornar principal / inativar / excluir).
  const acaoForma = async (action: 'setDefault' | 'deactivate' | 'remove', f: FormaPagamentoModel) => {
    if (!clinicaId) return;
    setMenuId(null);
    if (
      action === 'remove' &&
      !(await confirmar({
        variant: 'danger',
        title: 'Excluir este cartão?',
        message: 'Ele deixa de ser usado nas próximas cobranças.',
        confirmLabel: 'Excluir',
      }))
    )
      return;
    const fn =
      action === 'setDefault' ? paymentMethodsRepo.setDefault : action === 'deactivate' ? paymentMethodsRepo.deactivate : paymentMethodsRepo.remove;
    const res = await fn(clinicaId, f.id);
    if (!res.ok) {
      toast.error(res.message ?? t('sub.error'));
      return;
    }
    toast.success(action === 'setDefault' ? 'Cartão principal atualizado' : action === 'deactivate' ? 'Cartão inativado' : 'Cartão excluído');
    reload();
  };

  // Remove o cartão "legado" (salvo antes da lista de formas).
  const acaoLegacy = async () => {
    if (!clinicaId) return;
    setMenuId(null);
    const ok = await confirmar({
      variant: 'danger',
      title: 'Excluir o cartão atual?',
      message: 'Ele deixa de ser usado nas próximas cobranças.',
      confirmLabel: 'Excluir',
    });
    if (!ok) return;
    const res = await paymentMethodsRepo.clearCurrent(clinicaId);
    if (!res.ok) {
      toast.error(res.message ?? t('sub.error'));
      return;
    }
    toast.success('Cartão removido');
    reload();
  };

  if (!clinicaId) return null;

  const statusOk = assinatura?.status === 'ativa';

  return (
    <div className="vas">
      <style>{ASSINATURA_CSS}</style>

      <PageHeader title="Assinatura" subtitle="Gerencie o plano, os pagamentos e a mensalidade da sua clínica." />

      {loading ? (
        <Loading />
      ) : (
        <>
          {/* STATUS HERO */}
          {assinatura && (
            <section className="hero-sub">
              <div className="hero-grid">
                <div className="hero-l">
                  <span className="tag"><span className="dot" />{t(`sub.status.${assinatura.status}`)}</span>
                  <div className="pname">{t('sub.planLabel')} {planoNome(planoId)} · <span>{cycleName(ciclo)}</span></div>
                  <p className="pdesc">{planos.find((p) => p.id === planoId)?.descricao ?? ''}</p>
                  {precoMensal != null && (
                    <div className="hero-price">
                      <span className="cur">R$</span>
                      <span className="amt">{precoMensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      <span className="per">/mês</span>
                      {ciclo !== 'mensal' && total != null && (
                        <span className="yr">{currency(total)} {ciclo === 'anual' ? 'ao ano' : 'no semestre'}</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="hero-r">
                  <div className="fact">
                    <div className="k"><Calendar /> Próxima cobrança</div>
                    <div className="v">{fmtDate(assinatura.proximoVencimento)}</div>
                    {total != null && <div className="s">{currency(total)}</div>}
                  </div>
                  <div className="fact">
                    <div className="k"><CreditCard /> Forma de pagamento</div>
                    <div className="v">{assinatura.cardLast4 ? `${brandLabel(assinatura.cardBrand)} •••• ${assinatura.cardLast4}` : assinatura.formaPagamento ? t(`sub.forma.${assinatura.formaPagamento}`) : 'Não definida'}</div>
                    <div className="s">{assinatura.cardExp ? `Expira ${assinatura.cardExp}` : statusOk ? 'Renova automaticamente' : 'Defina abaixo'}</div>
                  </div>
                  <div className="fact">
                    <div className="k"><Clock /> Ciclo</div>
                    <div className="v">{cycleName(ciclo)}</div>
                    <div className="s">{assinatura.status === 'trial' ? `Trial até ${fmtDate(assinatura.trialAte)}` : 'Renovação automática'}</div>
                  </div>
                  <div className="fact">
                    <div className="k"><CheckCircle2 /> Cliente desde</div>
                    <div className="v">{fmtDate(assinatura.dataInicio)}</div>
                    <div className="s">{statusOk ? 'Assinatura ativa' : t(`sub.status.${assinatura.status}`)}</div>
                  </div>
                  <div className="hero-actions">
                    <button className="btn btn-gold" onClick={() => navigate('/admin/assinatura/planos')}>
                      {assinatura.status === 'ativa' ? 'Alterar plano' : 'Escolher plano'} <ArrowRight />
                    </button>
                    <a className="btn btn-light" href="#forma">Gerenciar pagamento</a>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* TWO COLUMNS */}
          <div className="cols">
            {/* ALTERAR / TROCAR PLANO (ativa: troca sem proração, vale no próximo vencimento) */}
            <section className="card" id="alterar">
              <div className="card-head">
                <div className="ico-t">
                  <span className="ic"><TrendingUp /></span>
                  <div>
                    <h2>{statusOk ? 'Trocar de plano' : 'Alterar plano'}</h2>
                    <div className="sub">{statusOk ? 'A troca vale a partir do próximo vencimento, sem cobrança extra agora.' : 'Faça upgrade ou downgrade quando quiser.'}</div>
                  </div>
                </div>
                <div className="seg">
                  {CICLOS.map((c) => (
                    <button key={c} className={ciclo === c ? 'on' : ''} onClick={() => { setCiclo(c); setPix(null); }}>
                      {cycleName(c)}{c === 'anual' && <span className="save">−2 meses</span>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="plans">
                {planos.map((p) => {
                  const pm = precoDe(p.id, ciclo);
                  const sel = planoId === p.id;
                  const atual = assinatura?.planoId === p.id;
                  return (
                    <div key={p.id} className={`plan${sel ? ' sel' : ''}`} onClick={() => { setPlanoId(p.id); setPix(null); }}>
                      <div className="radio"><span /></div>
                      <div>
                        <div className="pn">{p.nome}{atual && <span className="tag-current">Plano atual</span>}</div>
                        <div className="pc">{p.descricao ?? ''}</div>
                      </div>
                      <div className="pr"><div className="amt">R$ <span>{pm != null ? pm.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : 'sob consulta'}</span></div><div className="per">/mês</div></div>
                    </div>
                  );
                })}
              </div>

              <div className="change-foot">
                {statusOk ? (
                  <>
                    <div className="summ">
                      {!planoCicloChanged ? (
                        <>Você está no <b>{planoNome(planoId)} {cycleName(ciclo)}</b>, sem nenhuma alteração.</>
                      ) : (
                        <>Trocar para <b className="new">{planoNome(planoId)} {cycleName(ciclo)}</b>{total != null && <> por {currency(total)}{ciclo !== 'mensal' ? ` no ${ciclo === 'anual' ? 'ano' : 'semestre'}` : '/mês'}</>}. Vale no próximo vencimento.</>
                      )}
                    </div>
                    <button className="btn btn-primary" disabled={!planoCicloChanged || saving} onClick={trocarPlano}>
                      {saving ? t('common.saving') : 'Trocar plano'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="summ">
                      {!changed ? (
                        <>Você está no <b>{planoNome(planoId)} {cycleName(ciclo)}</b>, sem nenhuma alteração.</>
                      ) : (
                        <>Alterar para <b className="new">{planoNome(planoId)} {cycleName(ciclo)}</b>{total != null && <> por {currency(total)}{ciclo !== 'mensal' ? ` no ${ciclo === 'anual' ? 'ano' : 'semestre'}` : '/mês'}</>}.</>
                      )}
                    </div>
                    <button className="btn btn-primary" disabled={!podeAtualizar || saving} onClick={atualizar}>
                      {saving ? t('common.saving') : 'Atualizar plano'}
                    </button>
                  </>
                )}
              </div>
            </section>

            {/* FORMA DE PAGAMENTO */}
            <section className="card" id="forma">
              <div className="card-head">
                <div className="ico-t">
                  <span className="ic"><CreditCard /></span>
                  <div><h2>Forma de pagamento</h2><div className="sub">Como a mensalidade será cobrada.</div></div>
                </div>
              </div>

              {/* Cartões cadastrados (com menu de 3 pontos) */}
              {formas.map((f) => (
                <div className="pay-current" key={f.id} style={{ position: 'relative' }}>
                  <span className="brand-card" />
                  <div className="pi">
                    <div className="t">
                      {brandLabel(f.brand)} •••• {f.last4}
                      {f.principal && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: 'var(--green)' }}>• Principal</span>}
                    </div>
                    <div className="s">**** **** **** {f.last4}{f.exp ? ` · expira ${f.exp}` : ''}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Opções do cartão"
                    onClick={() => setMenuId(menuId === f.id ? null : f.id)}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--ink-light)', padding: 6, borderRadius: 8, lineHeight: 0 }}
                  >
                    <MoreVertical />
                  </button>
                  {menuId === f.id && (
                    <div className="bg-white" style={{ position: 'absolute', top: 'calc(100% - 4px)', right: 8, zIndex: 20, border: '1px solid var(--divider)', borderRadius: 12, boxShadow: 'var(--sh-md)', minWidth: 190, overflow: 'hidden' }}>
                      {!f.principal && (
                        <button type="button" style={KEBAB_ITEM} onClick={() => acaoForma('setDefault', f)}>
                          <Star size={15} /> Tornar principal
                        </button>
                      )}
                      <button type="button" style={KEBAB_ITEM} onClick={() => acaoForma('deactivate', f)}>
                        <Ban size={15} /> Inativar
                      </button>
                      <button className="text-status-error" type="button" style={{ ...KEBAB_ITEM }} onClick={() => acaoForma('remove', f)}>
                        <Trash2 size={15} /> Excluir
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {/* Cartão salvo antes da lista de formas — agora gerenciável (excluir) */}
              {formas.length === 0 && assinatura?.cardLast4 && (
                <div className="pay-current" style={{ position: 'relative' }}>
                  <span className="brand-card" />
                  <div className="pi">
                    <div className="t">{brandLabel(assinatura.cardBrand)} •••• {assinatura.cardLast4}</div>
                    <div className="s">**** **** **** {assinatura.cardLast4}{assinatura.cardExp ? ` · expira ${assinatura.cardExp}` : ''}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Opções do cartão"
                    onClick={() => setMenuId(menuId === 'legacy' ? null : 'legacy')}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--ink-light)', padding: 6, borderRadius: 8, lineHeight: 0 }}
                  >
                    <MoreVertical />
                  </button>
                  {menuId === 'legacy' && (
                    <div className="bg-white" style={{ position: 'absolute', top: 'calc(100% - 4px)', right: 8, zIndex: 20, border: '1px solid var(--divider)', borderRadius: 12, boxShadow: 'var(--sh-md)', minWidth: 190, overflow: 'hidden' }}>
                      <button className="text-status-error" type="button" style={{ ...KEBAB_ITEM }} onClick={acaoLegacy}>
                        <Trash2 size={15} /> Excluir
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Fecha o menu de 3 pontos ao clicar fora */}
              {menuId && <div onClick={() => setMenuId(null)} style={{ position: 'fixed', inset: 0, zIndex: 15 }} />}
              {assinatura?.proximoVencimento && (assinatura.cardLast4 || assinatura.formaPagamento) && (
                <div className="pay-next">
                  {assinatura.formaPagamento === 'cartao' ? 'Próximo débito' : 'Próximo vencimento'} em <b>{fmtDate(assinatura.proximoVencimento)}</b>
                  {curTotal != null && <> · {currency(curTotal)}</>}
                </div>
              )}

              {!mostrarForm && (
                <button
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 16, marginBottom: 16 }}
                  onClick={() => { setTrocarForma(true); setPix(null); }}
                >
                  <CreditCard /> Cadastrar nova forma de pagamento
                </button>
              )}

              {mostrarForm && (
              <>
              <div className="pay-methods">
                {(['cartao', 'pix', 'boleto'] as FormaAssinatura[]).map((f) => (
                  <button key={f} className={`pm${forma === f ? ' on' : ''}`} onClick={() => { setForma(f); setPix(null); }}>
                    <CreditCard />{t(`sub.forma.${f}`)}
                  </button>
                ))}
              </div>

              <div className="pay-body">
                <div className="field">
                  <label className="lbl">CPF/CNPJ da clínica</label>
                  <input className="inp" value={cpfCnpj} onChange={(e) => setCpfCnpj(cpfCnpjMask(e.target.value))} placeholder="00.000.000/0000-00" inputMode="numeric" />
                </div>

                {forma === 'cartao' && (
                  <>
                    <div className="field"><label className="lbl">Número do cartão</label><input className="inp" value={cardNumber} onChange={(e) => setCardNumber(maskCard(e.target.value))} placeholder="0000 0000 0000 0000" inputMode="numeric" /></div>
                    <div className="field"><label className="lbl">Nome impresso no cartão</label><input className="inp" value={cardName} onChange={(e) => setCardName(e.target.value.toUpperCase())} placeholder="Nome como no cartão" /></div>
                    <div className="field"><label className="lbl">Telefone do titular (com DDD)</label><input className="inp" value={cardPhone} onChange={(e) => setCardPhone(phoneMask(e.target.value))} placeholder="(11) 99999-9999" inputMode="numeric" /></div>
                    <div className="field-row">
                      <div className="field"><label className="lbl">Validade</label><input className="inp" value={cardExpiry} onChange={(e) => setCardExpiry(maskExpiry(e.target.value))} placeholder="MM/AA" inputMode="numeric" /></div>
                      <div className="field"><label className="lbl">CVV</label><input className="inp" value={cardCvv} onChange={(e) => setCardCvv(onlyDigits(e.target.value).slice(0, 4))} placeholder="123" inputMode="numeric" /></div>
                    </div>
                    {ciclo !== 'mensal' && total != null && (
                      <div className="field">
                        <label className="lbl">Parcelamento</label>
                        <select className="inp" value={parcelasSel} onChange={(e) => setParcelas(parseInt(e.target.value, 10))}>
                          {Array.from({ length: maxParcelas }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {n}x de {currency(Math.round((total / n) * 100) / 100)}{n === 1 ? ' (à vista)' : ' sem juros'}
                            </option>
                          ))}
                        </select>
                        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-light)' }}>
                          Total {currency(total)}
                          {parcelasSel > 1 ? ' · parcelado sem juros' : ''}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* PIX: o QR code só aparece DEPOIS de gerar (bloco {pix && ...} abaixo). */}
                {forma === 'boleto' && !pix && <div className="boleto-box"><div className="ic"><FileText /></div><p>Ao confirmar, geramos um boleto com vencimento em alguns dias úteis.</p></div>}

                {pix && (
                  <div className="pix-box">
                    {pix.qrBase64 && <img loading="lazy" decoding="async" className="qr-img" src={`data:image/png;base64,${pix.qrBase64}`} alt="QR PIX" />}
                    {pix.payload && (
                      <>
                        <div className="pix-code">{pix.payload}</div>
                        <button className="btn btn-ghost btn-sm" onClick={copiarPix}><Copy /> {t('chk.copyPix')}</button>
                      </>
                    )}
                    {pix.url && <a className="btn btn-ghost btn-sm" href={pix.url} target="_blank" rel="noreferrer">{t('sub.openInvoice')}</a>}
                  </div>
                )}

                {!(temForma && forma === 'cartao') && (
                  <div className="field">
                    <label className="lbl">Cupom de desconto (1ª cobrança)</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="inp"
                        style={{ flex: 1 }}
                        value={cupomCodigo}
                        onChange={(e) => { setCupomCodigo(e.target.value.toUpperCase()); setCupomInfo(null); }}
                        placeholder="BEMVINDO10"
                      />
                      <button type="button" className="btn btn-ghost" onClick={aplicarCupom}>Aplicar</button>
                    </div>
                    {cupomInfo?.ok && totalComDesconto != null && (
                      <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--green)', fontWeight: 600 }}>
                        Cupom aplicado: −{currency(descontoPreview)} · Total {currency(totalComDesconto)}
                      </div>
                    )}
                    {cupomInfo && !cupomInfo.ok && (
                      <div className="text-status-error" style={{ marginTop: 6, fontSize: 12.5 }}>Cupom inválido ou expirado.</div>
                    )}
                  </div>
                )}

                <button
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                  disabled={!podeAtualizar || saving}
                  onClick={temForma && forma === 'cartao' ? salvarForma : atualizar}
                >
                  {saving
                    ? t('common.saving')
                    : temForma && forma === 'cartao'
                      ? 'Salvar cartão'
                      : forma === 'cartao'
                        ? 'Salvar cartão e assinar'
                        : forma === 'pix'
                          ? `Gerar PIX para pagar${(totalComDesconto ?? total) != null ? ` · ${currency(totalComDesconto ?? total)}` : ''}`
                          : 'Gerar boleto'}
                </button>
                {!podeAtualizar && !saving && (
                  <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--ink-light)', textAlign: 'center' }}>
                    {!cpfValido
                      ? 'Informe um CPF/CNPJ válido para continuar.'
                      : forma === 'cartao' && !cartaoValido
                        ? 'Preencha os dados do cartão para assinar.'
                        : !changed
                          ? 'Você já está usando essa forma de pagamento.'
                          : 'Selecione um plano para continuar.'}
                  </div>
                )}

                <div className="secure"><Lock /> {t('sub.secureNote')}</div>
              </div>
              </>
              )}
            </section>
          </div>

          {/* HISTÓRICO */}
          <section className="card">
            <div className="card-head" style={{ paddingBottom: 16 }}>
              <div className="ico-t">
                <span className="ic"><FileText /></span>
                <div><h2>Histórico de cobranças</h2><div className="sub">Faturas e recibos da sua clínica.</div></div>
              </div>
            </div>
            {faturas.length === 0 ? (
              <p style={{ color: 'var(--ink-light)', padding: '4px 24px 24px', fontSize: 14 }}>Nenhuma cobrança ainda.</p>
            ) : (
              <table className="tbl">
                <thead><tr><th>Data</th><th>Descrição</th><th>Status</th><th className="right">Valor</th></tr></thead>
                <tbody>
                  {faturas.map((f) => (
                    <tr key={f.id}>
                      <td>{fmtDate(f.vencimento ?? f.criadoEm)}</td>
                      <td className="desc">{f.descricao ?? 'Fatura'}{f.formaPagamento ? ` · ${t(`sub.forma.${f.formaPagamento}`)}` : ''}{f.formaPagamento === 'cartao' && assinatura?.cardLast4 ? ` •••• ${assinatura.cardLast4}` : ''}</td>
                      <td><span className={`status ${f.status === 'pago' ? 'paid' : 'open'}`}><span className="d" />{t(`sub.fatura.${f.status}`)}</span></td>
                      <td className="right" style={{ fontWeight: 600 }}>{currency(f.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* CANCELAR / REATIVAR */}
          {assinatura?.status === 'cancelada' ? (
            <div className="foot-note" style={{ background: COLOR_WARNING_LIGHT, borderColor: COLOR_WARNING }}>
              <div className="t">
                <b>Assinatura cancelada.</b> Você mantém o acesso até{' '}
                <b>{fmtDate(assinatura.proximoVencimento ?? assinatura.trialAte)}</b>. Para voltar, escolha um plano novamente.
              </div>
              <a className="link-muted" onClick={() => navigate('/admin/assinatura/planos')}>Reativar assinatura</a>
            </div>
          ) : assinatura && ['ativa', 'trial', 'inadimplente'].includes(assinatura.status) ? (
            <div className="foot-note">
              <div className="t"><b>Precisa pausar?</b> Você pode trocar de plano ou cancelar quando quiser, sem multa. O acesso continua até o fim do período pago.</div>
              <a className="link-muted" onClick={cancelar}>Cancelar assinatura</a>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
