import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Ban,
  Clock,
  CreditCard,
  FileText,
  Lock,
  MoreVertical,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { paymentMethodsRepo } from '@/repositories/paymentMethods';
import { useAuth } from '@/stores/auth';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import type { AssinaturaFaturaModel, FormaPagamentoModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { ItemDado } from '@/components/common/ItemCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { CartaoCampos, PagarFaturaModal } from './CartaoCampos';
import {
  CARTAO_VAZIO,
  bandeira,
  cartaoParaApi,
  cartaoValido,
  cpfCnpjValido,
  diasAte,
  faturaEmAberto,
  fmtData,
  onlyDigits,
  precoDe,
  totalCiclo,
  useAssinatura,
  type CartaoDigitado,
} from './assinaturaDados';
import { humanizeError } from '@/lib/errors';

const TOM_FATURA: Record<string, 'success' | 'warning' | 'error' | 'neutral'> = {
  pago: 'success',
  pendente: 'warning',
  vencido: 'error',
  cancelado: 'error',
  estornado: 'neutral',
};

/**
 * Assinatura (resumo): aviso do que precisa de ação, o plano, a forma de pagamento,
 * as cobranças e o cancelamento. Trocar de plano é um fluxo próprio, em passos
 * (/admin/assinatura/planos).
 */
export default function AdminAssinaturaPage() {
  const t = useT();
  const lang = useI18n((st) => st.lang);
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const { data, isLoading, refetch } = useAssinatura(clinicaId);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [addCartao, setAddCartao] = useState(false);
  const [pagar, setPagar] = useState<AssinaturaFaturaModel | null>(null);

  if (!clinicaId) return null;
  if (isLoading || !data) return <Loading />;

  const { assinatura, planos, precos, faturas, formas, trocaPendente } = data;
  const data_ = (iso: string | null) => fmtData(iso, lang);
  const ciclo = assinatura?.ciclo ?? 'mensal';
  const plano = planos.find((p) => p.id === assinatura?.planoId);
  const planoNome = plano?.nome ?? assinatura?.planoNome ?? '';
  const preco = assinatura ? precoDe(precos, assinatura.planoId, ciclo) : null;
  const total = preco ? totalCiclo(preco.precoMensal, ciclo) : null;
  const aberta = faturaEmAberto(faturas);
  const irTrocar = (inicio?: 'pagamento') => navigate('/admin/assinatura/planos', inicio ? { state: { inicio } } : undefined);

  const formaTexto = assinatura?.cardLast4
    ? `${bandeira(assinatura.cardBrand, t('assinar.card'))} •••• ${assinatura.cardLast4}`
    : assinatura?.formaPagamento
      ? t(`assinatura.forma.${assinatura.formaPagamento}`)
      : t('assinar.noMethod');

  // ---------- ações ----------
  const desistirDaTroca = async () => {
    const ok = await confirmar({
      title: t('assinar.cancelChangeTitle'),
      message: t('assinar.cancelChangeMsg'),
      confirmLabel: t('assinar.cancelChange'),
    });
    if (!ok) return;
    const res = await subscriptionsRepo.cancelChange(clinicaId);
    if (!res.ok) return toast.error(humanizeError(res, t('assinatura.error')));
    toast.success(t('assinar.cancelChangeDone'));
    refetch();
  };

  const acaoForma = async (action: 'setDefault' | 'deactivate' | 'remove', f: FormaPagamentoModel | null) => {
    setMenuId(null);
    if (action === 'remove') {
      const ok = await confirmar({
        variant: 'danger',
        title: t('assinar.removeCardTitle'),
        message: t('assinar.removeCardMsg'),
        confirmLabel: t('comum.remover'),
      });
      if (!ok) return;
    }
    const res = !f
      ? await paymentMethodsRepo.clearCurrent(clinicaId)
      : action === 'setDefault'
        ? await paymentMethodsRepo.setDefault(clinicaId, f.id)
        : action === 'deactivate'
          ? await paymentMethodsRepo.deactivate(clinicaId, f.id)
          : await paymentMethodsRepo.remove(clinicaId, f.id);
    if (!res.ok) {
      toast.error(humanizeError(res, t('assinatura.error')));
      return;
    }
    toast.success(action === 'setDefault' ? t('assinar.cardDefaultOk') : action === 'deactivate' ? t('assinar.cardDeactivatedOk') : t('assinar.cardRemovedOk'));
    refetch();
  };

  const cancelar = async () => {
    const ok = await confirmar({
      variant: 'danger',
      title: t('assinar.cancelTitle'),
      message: t('assinar.cancelMsg', { data: data_(assinatura?.proximoVencimento ?? assinatura?.trialAte ?? null) }),
      cancelLabel: t('assinar.keep'),
      confirmLabel: t('assinar.cancelConfirm'),
    });
    if (!ok) return;
    const res = await subscriptionsRepo.cancel(clinicaId);
    if (!res.ok) {
      toast.error(humanizeError(res, t('assinatura.error')));
      return;
    }
    toast.success(res.acessoAte ? t('assinar.cancelledUntil', { data: data_(res.acessoAte) }) : t('assinar.cancelled'));
    refetch();
  };

  // ---------- aviso do topo: o que precisa de ação ----------
  let aviso: ReactNode = null;
  if (assinatura) {
    const atrasada = assinatura.status === 'inadimplente' || aberta?.status === 'vencido';
    if (atrasada) {
      aviso = (
        <Aviso
          tom="erro"
          icone={<AlertTriangle />}
          titulo={t('assinar.lateTitle')}
          texto={
            <>
              {aberta ? t('assinar.lateBody', { valor: moeda(aberta.valor), data: data_(aberta.vencimento) }) : t('assinar.lateBodyNoInvoice')}
              {assinatura.bloqueioEm && <> {t('assinar.blockOn', { data: data_(assinatura.bloqueioEm) })}</>}
            </>
          }
          acao={
            aberta && (aberta.pixPayload || aberta.urlFatura) ? (
              <Button onClick={() => setPagar(aberta)}>{t('assinar.payNow')}</Button>
            ) : (
              <Button onClick={() => irTrocar('pagamento')}>{t('assinar.updatePayment')}</Button>
            )
          }
        />
      );
    } else if (aberta) {
      aviso = (
        <Aviso
          tom="alerta"
          icone={<Clock />}
          titulo={t('assinar.openTitle')}
          texto={t('assinar.openBody', { valor: moeda(aberta.valor), data: data_(aberta.vencimento) })}
          acao={(aberta.pixPayload || aberta.urlFatura) && <Button onClick={() => setPagar(aberta)}>{t('assinar.payNow')}</Button>}
        />
      );
    } else if (assinatura.status === 'trial') {
      const dias = diasAte(assinatura.trialAte);
      aviso = (
        <Aviso
          tom="info"
          icone={<Sparkles />}
          titulo={t('assinar.trialTitle', { data: data_(assinatura.trialAte) })}
          texto={dias === 1 ? t('assinar.trialBodyOne') : t('assinar.trialBody', { n: dias })}
          acao={<Button onClick={() => irTrocar()}>{t('assinatura.choosePlan')}</Button>}
        />
      );
    } else if (assinatura.status === 'cancelada') {
      aviso = (
        <Aviso
          tom="alerta"
          icone={<Ban />}
          titulo={t('assinar.cancelledTitle')}
          texto={t('assinar.cancelledBody', { data: data_(assinatura.proximoVencimento ?? assinatura.trialAte) })}
          acao={<Button onClick={() => irTrocar()}>{t('assinar.reactivate')}</Button>}
        />
      );
    } else if (assinatura.status === 'expirada') {
      aviso = (
        <Aviso
          tom="erro"
          icone={<AlertTriangle />}
          titulo={t('assinar.expiredTitle')}
          texto={t('assinar.expiredBody')}
          acao={<Button onClick={() => irTrocar()}>{t('assinatura.choosePlan')}</Button>}
        />
      );
    }
  }

  const statusTom =
    assinatura?.status === 'ativa' ? 'success' : assinatura?.status === 'trial' ? 'info' : assinatura?.status === 'cancelada' ? 'warning' : 'error';

  return (
    <div>
      <PageHeader title={t('assinatura.title')} />

      {aviso && <div className="mb-8">{aviso}</div>}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-8">
          {/* ---------- Plano ---------- */}
          <section>
            <p className="eyebrow">{t('assinar.yourPlan')}</p>
            <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
              {assinatura ? t('assinar.planName', { nome: planoNome }) : t('assinar.noPlan')}
            </h2>
            <div className="rounded-2xl bg-bg-card p-4 shadow-card">
              {assinatura ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTom}>{t(`assinatura.status.${assinatura.status}`)}</Badge>
                    <span className="text-sm text-ink-muted">{t(`assinatura.cycle.${ciclo}`)}</span>
                  </div>
                  {preco && (
                    <p className="mt-3 text-ink">
                      <span className="num text-3xl font-bold">{moeda(preco.precoMensal)}</span>
                      <span className="text-sm text-ink-muted">{t('assinatura.perMonth')}</span>
                    </p>
                  )}
                  {ciclo !== 'mensal' && total != null && (
                    <p className="text-sm text-ink-muted">
                      {t(ciclo === 'anual' ? 'assinar.billedYear' : 'assinar.billedSemester', { valor: moeda(total) })}
                    </p>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-4 border-t border-divider pt-4">
                    <ItemDado
                      rotulo={assinatura.status === 'trial' ? t('assinar.firstCharge') : assinatura.status === 'cancelada' ? t('assinar.accessUntil') : t('assinar.nextCharge')}
                      valor={data_(assinatura.status === 'trial' ? assinatura.trialAte : assinatura.proximoVencimento) || t('assinar.noDate')}
                    />
                    <ItemDado rotulo={t('assinar.payMethod')} valor={formaTexto} />
                  </div>
                  {trocaPendente && (
                    <div className="mt-4 rounded-xl border border-accent/30 bg-accent/10 p-3">
                      <p className="text-sm font-semibold text-primary">
                        {trocaPendente.tipo === 'upgrade'
                          ? t('assinar.pendingUpgrade', { plano: trocaPendente.planoNome, valor: moeda(trocaPendente.diferenca ?? 0) })
                          : t('assinar.pendingScheduled', { plano: trocaPendente.planoNome, data: data_(trocaPendente.valeEm) })}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {trocaPendente.tipo === 'upgrade' && trocaPendente.urlFatura && (
                          <Button size="sm" onClick={() => window.open(trocaPendente.urlFatura!, '_blank', 'noopener')}>
                            {t('assinar.payDifference')}
                          </Button>
                        )}
                        <Button size="sm" variant="text" onClick={desistirDaTroca}>
                          {t('assinar.cancelChange')}
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* Teste, cancelada e atrasada já têm o botão no aviso do topo. */}
                  {assinatura.status === 'ativa' && !trocaPendente && (
                    <div className="mt-4 flex flex-wrap gap-3">
                      <Button onClick={() => irTrocar()}>{t('assinar.changePlan')}</Button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-start gap-3">
                  <p className="text-sm text-ink-muted">{t('assinar.noPlanBody')}</p>
                  <Button onClick={() => irTrocar()}>{t('assinatura.choosePlan')}</Button>
                </div>
              )}
            </div>
          </section>

          {/* ---------- Forma de pagamento ---------- */}
          <section>
            <p className="eyebrow">{t('assinar.howYouPay')}</p>
            <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('assinar.payMethod')}</h2>
            <ul className="divide-y divide-divider rounded-2xl bg-bg-card shadow-card">
              {formas.map((f) => (
                <LinhaForma
                  key={f.id}
                  icone={<CreditCard />}
                  titulo={`${bandeira(f.brand, t('assinar.card'))} •••• ${f.last4}`}
                  apoio={[f.exp ? t('assinar.expires', { data: f.exp }) : null, f.principal ? t('assinar.default') : null].filter(Boolean).join(' · ')}
                  menuAberto={menuId === f.id}
                  onMenu={() => setMenuId(menuId === f.id ? null : f.id)}
                  onFecharMenu={() => setMenuId(null)}
                  itens={[
                    ...(!f.principal ? [{ icone: <Star />, rotulo: t('assinar.makeDefault'), onClick: () => acaoForma('setDefault', f) }] : []),
                    { icone: <Ban />, rotulo: t('assinar.deactivate'), onClick: () => acaoForma('deactivate', f) },
                    { icone: <Trash2 />, rotulo: t('comum.remover'), onClick: () => acaoForma('remove', f), perigo: true },
                  ]}
                />
              ))}
              {formas.length === 0 && assinatura?.cardLast4 && (
                <LinhaForma
                  icone={<CreditCard />}
                  titulo={formaTexto}
                  apoio={assinatura.cardExp ? t('assinar.expires', { data: assinatura.cardExp }) : ''}
                  menuAberto={menuId === 'legado'}
                  onMenu={() => setMenuId(menuId === 'legado' ? null : 'legado')}
                  onFecharMenu={() => setMenuId(null)}
                  itens={[{ icone: <Trash2 />, rotulo: t('comum.remover'), onClick: () => acaoForma('remove', null), perigo: true }]}
                />
              )}
              {formas.length === 0 && !assinatura?.cardLast4 && (
                <li className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
                    {assinatura?.formaPagamento === 'pix' ? <PixIcon /> : assinatura?.formaPagamento === 'boleto' ? <FileText /> : <CreditCard />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-primary">{formaTexto}</p>
                    <p className="text-sm text-ink-muted">
                      {assinatura?.formaPagamento ? t('assinar.manualBody') : t('assinar.noMethodBody')}
                    </p>
                  </div>
                </li>
              )}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {assinatura?.formaPagamento === 'cartao' || formas.length > 0 ? (
                <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddCartao(true)}>
                  {t('assinar.addCard')}
                </Button>
              ) : null}
              {assinatura?.formaPagamento && (
                <button type="button" className="link-action text-sm" onClick={() => irTrocar('pagamento')}>
                  {t('assinar.changeMethod')}
                </button>
              )}
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-ink-muted">
              <Lock className="h-4 w-4 shrink-0" /> {t('assinatura.secureNote')}
            </p>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          {/* ---------- Cobranças ---------- */}
          <section>
            <p className="eyebrow">{t('assinar.history')}</p>
            <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('assinar.charges')}</h2>
            {faturas.length === 0 ? (
              <div className="rounded-2xl bg-bg-card p-4 text-sm text-ink-muted shadow-card">{t('assinar.noCharges')}</div>
            ) : (
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {faturas.map((f) => {
                  const podePagar = (f.status === 'pendente' || f.status === 'vencido') && !!(f.pixPayload || f.urlFatura);
                  return (
                    <li key={f.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-primary">{f.descricao ?? t('assinar.invoice')}</p>
                        <p className="truncate text-sm text-ink-muted">
                          <span className="num">{data_(f.vencimento ?? f.criadoEm)}</span>
                          {f.formaPagamento ? ` · ${t(`assinatura.forma.${f.formaPagamento}`)}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="num font-semibold text-ink">{moeda(f.valor)}</span>
                        {podePagar ? (
                          <button type="button" className="link-action text-sm" onClick={() => setPagar(f)}>
                            {t('assinar.pay')}
                          </button>
                        ) : (
                          <Badge tone={TOM_FATURA[f.status] ?? 'neutral'}>{t(`assinatura.fatura.${f.status}`)}</Badge>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* ---------- Cancelar ---------- */}
          {assinatura && ['ativa', 'trial', 'inadimplente'].includes(assinatura.status) && (
            <section className="rounded-2xl border border-divider p-4">
              <p className="font-semibold text-primary">{t('assinar.pauseTitle')}</p>
              <p className="mt-1 text-sm text-ink-muted">{t('assinar.pauseBody')}</p>
              <button type="button" className="mt-3 text-sm font-semibold text-status-error hover:underline" onClick={cancelar}>
                {t('assinar.cancelConfirm')}
              </button>
            </section>
          )}
        </div>
      </div>

      <NovoCartaoModal
        open={addCartao}
        clinicaId={clinicaId}
        onClose={() => setAddCartao(false)}
        onSalvo={() => {
          setAddCartao(false);
          refetch();
        }}
      />
      <PagarFaturaModal fatura={pagar} onClose={() => setPagar(null)} />
    </div>
  );
}

/** Aviso do topo: cor pelo tom, texto e o botão que resolve. */
function Aviso({
  tom,
  icone,
  titulo,
  texto,
  acao,
}: {
  tom: 'info' | 'alerta' | 'erro';
  icone: ReactNode;
  titulo: ReactNode;
  texto: ReactNode;
  acao?: ReactNode;
}) {
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center',
        tom === 'erro' && 'border-status-error/30 bg-status-error-light',
        tom === 'alerta' && 'border-status-warning/30 bg-status-warning-light',
        tom === 'info' && 'border-accent/30 bg-accent/10',
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={cn(
            'mt-0.5 shrink-0 [&>svg]:h-5 [&>svg]:w-5',
            tom === 'erro' ? 'text-status-error' : tom === 'alerta' ? 'text-status-warning' : 'text-accent-ink',
          )}
        >
          {icone}
        </span>
        <div className="min-w-0">
          <p className={cn('font-semibold', tom === 'erro' ? 'text-status-error' : tom === 'alerta' ? 'text-status-warning' : 'text-primary')}>
            {titulo}
          </p>
          <p className="text-sm text-ink">{texto}</p>
        </div>
      </div>
      {acao && <div className="shrink-0">{acao}</div>}
    </div>
  );
}

/** Linha de um meio de pagamento salvo, com menu ⋮. */
function LinhaForma({
  icone,
  titulo,
  apoio,
  menuAberto,
  onMenu,
  onFecharMenu,
  itens,
}: {
  icone: ReactNode;
  titulo: string;
  apoio: string;
  menuAberto: boolean;
  onMenu: () => void;
  onFecharMenu: () => void;
  itens: { icone: ReactNode; rotulo: string; onClick: () => void; perigo?: boolean }[];
}) {
  const t = useT();
  return (
    <li className={cn('relative flex items-center gap-3 px-4 py-3', menuAberto && 'z-30')}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">{icone}</span>
      <div className="min-w-0 flex-1">
        <p className="num truncate font-semibold text-primary">{titulo}</p>
        {apoio && <p className="truncate text-sm text-ink-muted">{apoio}</p>}
      </div>
      <button type="button" className="icon-btn -mr-2" aria-label={t('comum.acoes')} aria-expanded={menuAberto} onClick={onMenu}>
        <MoreVertical className="h-5 w-5" />
      </button>
      {menuAberto && (
        <>
          <div role="presentation" className="fixed inset-0 z-40" onClick={onFecharMenu} />
          <div className="absolute right-4 top-full z-50 -mt-2 w-56 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
            {itens.map((it) => (
              <button
                key={it.rotulo}
                type="button"
                onClick={it.onClick}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg [&>svg]:h-4 [&>svg]:w-4',
                  it.perigo ? 'text-status-error' : 'text-ink',
                )}
              >
                {it.icone}
                {it.rotulo}
              </button>
            ))}
          </div>
        </>
      )}
    </li>
  );
}

/** Cadastrar um cartão novo (vira o principal), sem mexer no plano. */
function NovoCartaoModal({
  open,
  clinicaId,
  onClose,
  onSalvo,
}: {
  open: boolean;
  clinicaId: string;
  onClose: () => void;
  onSalvo: () => void;
}) {
  const t = useT();
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [cartao, setCartao] = useState<CartaoDigitado>(CARTAO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const valido = cpfCnpjValido(cpfCnpj) && cartaoValido(cartao);

  const fechar = () => {
    setCartao(CARTAO_VAZIO);
    onClose();
  };

  const salvar = async () => {
    if (!valido) return;
    setSalvando(true);
    try {
      const res = await paymentMethodsRepo.add({
        clinicaId,
        card: cartaoParaApi(cartao),
        cpfCnpj: onlyDigits(cpfCnpj),
        holderPhone: onlyDigits(cartao.telefone) || undefined,
        principal: true,
      });
      if (!res.ok) {
        toast.error(
          res.code === 'card_exists' ? t('assinar.cardExists') : res.code === 'platform_not_configured' ? t('assinatura.notConfigured') : res.message ?? t('assinatura.error'),
        );
        return;
      }
      toast.success(t('assinar.cardSavedOk'));
      setCartao(CARTAO_VAZIO);
      onSalvo();
    } catch (e) {
      toast.error(humanizeError(e, t('assinatura.error')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={fechar}
      title={t('assinar.addCard')}
      subtitle={t('assinar.addCardSub')}
      icon={<CreditCard className="h-5 w-5" />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={fechar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando} disabled={!valido}>
            {t('assinar.saveCard')}
          </Button>
        </div>
      }
    >
      <CartaoCampos cpfCnpj={cpfCnpj} onCpfCnpj={setCpfCnpj} cartao={cartao} onCartao={setCartao} />
    </Modal>
  );
}
