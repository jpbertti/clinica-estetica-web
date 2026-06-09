import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Copy, CreditCard, Gift } from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { useAuth } from '@/stores/auth';
import { currency } from '@/utils/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { COLOR_PRIMARY, COLOR_ACCENT } from '@/theme/tokens';
import { useT } from '@/i18n';
import type {
  AssinaturaFaturaModel,
  AssinaturaModel,
  CicloCobranca,
  FormaAssinatura,
  PlanoModel,
  PlanoPrecoCicloModel,
} from '@/types/models';

const CICLOS: CicloCobranca[] = ['mensal', 'semestral', 'anual'];
const MESES: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };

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

export default function AdminAssinaturaPage() {
  const t = useT();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(true);
  const [assinatura, setAssinatura] = useState<AssinaturaModel | null>(null);
  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [precos, setPrecos] = useState<PlanoPrecoCicloModel[]>([]);
  const [faturas, setFaturas] = useState<AssinaturaFaturaModel[]>([]);

  // Form
  const [planoId, setPlanoId] = useState('');
  const [ciclo, setCiclo] = useState<CicloCobranca>('anual');
  const [forma, setForma] = useState<FormaAssinatura>('cartao');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [saving, setSaving] = useState(false);
  const [pix, setPix] = useState<{ payload: string | null; qrBase64?: string; url: string | null } | null>(null);

  const reload = () => {
    if (!clinicaId) return;
    setLoading(true);
    Promise.all([
      subscriptionsRepo.getByClinica(clinicaId),
      subscriptionsRepo.listAtivos(),
      subscriptionsRepo.listPrecosCiclo(),
      subscriptionsRepo.listFaturas(clinicaId).catch(() => []),
    ])
      .then(([a, ps, pc, fs]) => {
        setAssinatura(a);
        setPlanos(ps);
        setPrecos(pc);
        setFaturas(fs);
        setPlanoId((prev) => prev || a?.planoId || ps[0]?.id || '');
      })
      .catch((e) => toast.error(e?.message ?? t('common.loadError')))
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, [clinicaId]);

  const precoMensal = useMemo(
    () => precos.find((p) => p.planoId === planoId && p.ciclo === ciclo)?.precoMensal ?? null,
    [precos, planoId, ciclo],
  );
  const total = precoMensal != null ? Math.round(precoMensal * MESES[ciclo] * 100) / 100 : null;

  const cartaoValido =
    onlyDigits(cardNumber).length >= 13 &&
    cardName.trim().length >= 3 &&
    onlyDigits(cardExpiry).length === 4 &&
    onlyDigits(cardCvv).length >= 3;
  const cpfValido = onlyDigits(cpfCnpj).length === 11 || onlyDigits(cpfCnpj).length === 14;
  const podeAssinar = !!planoId && cpfValido && (forma !== 'cartao' || cartaoValido);

  const assinar = async () => {
    if (!clinicaId || !podeAssinar) return;
    setSaving(true);
    setPix(null);
    try {
      const res = await subscriptionsRepo.createSubscription({
        clinicaId,
        planoId,
        ciclo,
        forma,
        cpfCnpj: onlyDigits(cpfCnpj),
        card:
          forma === 'cartao'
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
        toast.error(res.code === 'platform_not_configured' ? t('sub.notConfigured') : res.message ?? t('sub.error'));
        return;
      }
      if (forma === 'cartao') {
        toast.success(t('sub.cardActive'));
        reload();
      } else if (res.fatura) {
        setPix({ payload: res.fatura.pixPayload, qrBase64: res.fatura.qrBase64, url: res.fatura.url });
        toast.success(t('sub.invoiceGenerated'));
        reload();
      } else {
        toast.success(t('sub.created'));
        reload();
      }
    } catch (e: any) {
      toast.error(e?.message ?? t('sub.error'));
    } finally {
      setSaving(false);
    }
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

  const statusLabel = (s: string) => t(`sub.status.${s}`);

  if (!clinicaId) return null;

  return (
    <div>
      <PageHeader title={t('sub.title')} subtitle={t('sub.subtitle')} />

      {loading ? (
        <p className="px-1 py-8 text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : (
        <div className="space-y-6">
          {/* Status atual */}
          {assinatura && (
            <div className="rounded-2xl border border-border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest" style={{ color: COLOR_ACCENT }}>
                    {t('sub.current')}
                  </p>
                  <p className="mt-1 font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
                    {assinatura.planoNome ?? '—'}
                    {assinatura.ciclo && <span className="text-sm font-medium"> · {t(`sub.cycle.${assinatura.ciclo}`)}</span>}
                  </p>
                </div>
                <span
                  className="rounded-full px-3 py-1 text-xs font-bold uppercase"
                  style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
                >
                  {statusLabel(assinatura.status)}
                </span>
              </div>
              {assinatura.proximoVencimento && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t('sub.nextDue')}: {new Date(assinatura.proximoVencimento).toLocaleDateString('pt-BR')}
                </p>
              )}
            </div>
          )}

          {/* Assinar / alterar */}
          <div className="rounded-2xl border border-border bg-white p-5">
            <h2 className="mb-4 inline-flex items-center gap-2 font-display text-base font-bold" style={{ color: COLOR_PRIMARY }}>
              <Gift className="h-4 w-4" style={{ color: COLOR_ACCENT }} /> {t('sub.choosePlan')}
            </h2>

            {/* Plano */}
            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>{t('sub.plan')}</span>
              <select value={planoId} onChange={(e) => setPlanoId(e.target.value)} className="input-field">
                {planos.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </label>

            {/* Ciclo */}
            <div className="mb-3 grid grid-cols-3 gap-2">
              {CICLOS.map((c) => {
                const pm = precos.find((p) => p.planoId === planoId && p.ciclo === c)?.precoMensal;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCiclo(c)}
                    className="rounded-[14px] p-3 text-left transition"
                    style={ciclo === c ? { border: `2px solid ${COLOR_PRIMARY}`, backgroundColor: `${COLOR_PRIMARY}0D` } : { border: '1px solid #E0E0E0' }}
                  >
                    <span className="block text-[12px] font-bold" style={{ color: COLOR_PRIMARY }}>{t(`sub.cycle.${c}`)}</span>
                    <span className="block font-display text-base font-bold" style={{ color: COLOR_PRIMARY }}>
                      {pm != null ? `${currency(pm)}` : '—'}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">{t('sub.perMonth')}</span>
                  </button>
                );
              })}
            </div>
            {total != null && (
              <p className="mb-4 text-sm" style={{ color: 'rgba(0,0,0,0.6)' }}>
                {t('sub.totalCharge')}: <b>{currency(total)}</b> {ciclo !== 'mensal' && <>· {t('sub.every')} {MESES[ciclo]} {t('sub.months')}</>}
              </p>
            )}

            {/* Forma */}
            <div className="mb-3 grid grid-cols-3 gap-2">
              {(['cartao', 'pix', 'boleto'] as FormaAssinatura[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => { setForma(f); setPix(null); }}
                  className="rounded-[14px] py-2.5 text-sm font-bold transition"
                  style={forma === f ? { backgroundColor: COLOR_PRIMARY, color: '#fff' } : { border: '1px solid #E0E0E0', color: COLOR_PRIMARY }}
                >
                  {t(`sub.forma.${f}`)}
                </button>
              ))}
            </div>

            {/* CPF/CNPJ */}
            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>{t('sub.cpfCnpj')}</span>
              <input value={cpfCnpj} onChange={(e) => setCpfCnpj(cpfCnpjMask(e.target.value))} placeholder="000.000.000-00" className="input-field" inputMode="numeric" />
            </label>

            {/* Cartão */}
            {forma === 'cartao' && (
              <div className="space-y-3 rounded-[14px] bg-[#0000000a] p-3">
                <input value={cardNumber} onChange={(e) => setCardNumber(maskCard(e.target.value))} placeholder={t('chk.cardNumber')} className="input-field" inputMode="numeric" />
                <input value={cardName} onChange={(e) => setCardName(e.target.value.toUpperCase())} placeholder={t('chk.cardName')} className="input-field" />
                <div className="grid grid-cols-2 gap-3">
                  <input value={cardExpiry} onChange={(e) => setCardExpiry(maskExpiry(e.target.value))} placeholder="MM/AA" className="input-field" inputMode="numeric" />
                  <input value={cardCvv} onChange={(e) => setCardCvv(onlyDigits(e.target.value).slice(0, 4))} placeholder="CVV" className="input-field" inputMode="numeric" />
                </div>
              </div>
            )}

            {/* PIX/Boleto gerado */}
            {pix && (
              <div className="mt-4 flex flex-col items-center rounded-[14px] border border-dashed p-4 text-center" style={{ borderColor: `${COLOR_ACCENT}88` }}>
                {pix.qrBase64 && <img src={`data:image/png;base64,${pix.qrBase64}`} alt="QR PIX" className="h-44 w-44 object-contain" />}
                {pix.payload && (
                  <>
                    <div className="mt-3 max-h-24 w-full select-all overflow-auto break-all rounded-[12px] p-3 text-left text-[12px]" style={{ backgroundColor: `${COLOR_PRIMARY}0A` }}>
                      {pix.payload}
                    </div>
                    <button onClick={copiarPix} className="mt-2 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white" style={{ backgroundColor: COLOR_PRIMARY }}>
                      <Copy className="h-4 w-4" /> {t('chk.copyPix')}
                    </button>
                  </>
                )}
                {pix.url && (
                  <a href={pix.url} target="_blank" rel="noreferrer" className="mt-2 text-sm font-bold underline" style={{ color: COLOR_PRIMARY }}>
                    {t('sub.openInvoice')}
                  </a>
                )}
              </div>
            )}

            <Button onClick={assinar} disabled={saving || !podeAssinar} className="mt-4 w-full">
              {saving ? t('common.saving') : (
                <span className="inline-flex items-center gap-2"><CreditCard className="h-4 w-4" /> {t('sub.subscribe')}</span>
              )}
            </Button>
            <p className="mt-2 text-center text-[12px] text-muted-foreground">{t('sub.secureNote')}</p>
          </div>

          {/* Faturas */}
          {faturas.length > 0 && (
            <div className="rounded-2xl border border-border bg-white p-5">
              <h2 className="mb-3 font-display text-base font-bold" style={{ color: COLOR_PRIMARY }}>{t('sub.invoices')}</h2>
              <div className="divide-y divide-border">
                {faturas.map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2 text-sm">
                    <div>
                      <p className="font-medium" style={{ color: COLOR_PRIMARY }}>{currency(f.valor)}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {f.vencimento ? new Date(f.vencimento).toLocaleDateString('pt-BR') : '—'}
                      </p>
                    </div>
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase" style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}>
                      {t(`sub.fatura.${f.status}`)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
