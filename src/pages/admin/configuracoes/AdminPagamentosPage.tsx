import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, CreditCard, Info, Trash2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { pagamentosRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { PagamentoConfigModel, PagamentoProvedor } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { humanizeError } from '@/lib/errors';
import { percentualSinalDe } from '@/utils/validacao';
import { dateTimeBR } from '@/utils/format';

const PROVEDORES: { value: PagamentoProvedor; label: string }[] = [
  { value: 'asaas', label: 'Asaas' },
  { value: 'pagarme', label: 'Pagar.me' },
  { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'stripe', label: 'Stripe' },
  { value: 'manual', label: 'Manual (sem gateway)' },
];

type CfgForm = Omit<PagamentoConfigModel, 'clinicaId'>;

const DEFAULT_CFG: CfgForm = {
  ativo: false,
  provedor: 'asaas',
  ambiente: 'sandbox',
  chaveApiFinal: null,
  webhookRegistradoEm: null,
  chavePublica: '',
  aceitaPix: true,
  aceitaCartao: true,
  permiteSinal: false,
  percentualSinal: 50,
};

export default function AdminPagamentosPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [cfg, setCfg] = useState<CfgForm>(DEFAULT_CFG);
  const [novaChave, setNovaChave] = useState('');
  const [removing, setRemoving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // "% do sinal" como foi digitado (item 2.22): apagar não vira "0" na hora.
  const [sinalTexto, setSinalTexto] = useState('50');
  const [erroSinal, setErroSinal] = useState<string | undefined>();

  useEffect(() => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    let cancel = false;
    setLoading(true);
    pagamentosRepo
      .getConfig(clinicaAtivaId)
      .then((c) => {
        if (cancel || !c) return;
        const { clinicaId: _omit, ...rest } = c;
        setCfg(rest);
        setSinalTexto(String(rest.percentualSinal ?? 50));
      })
      .catch((e: any) => toast.error(humanizeError(e, t('pag.loadError'))))
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaAtivaId]);

  const set = <K extends keyof typeof cfg>(key: K, value: (typeof cfg)[K]) =>
    setCfg((prev) => ({ ...prev, [key]: value }));

  const errMsg = (code?: string, message?: string) => {
    const known = ['invalid_key', 'webhook_error', 'forbidden'];
    if (code && known.includes(code)) return t(`pag.err.${code}`) + (code === 'webhook_error' && message ? ` (${message})` : '');
    return humanizeError({ message }, t('common.saveError'));
  };

  const handleSave = async () => {
    if (!clinicaAtivaId) return;
    const chave = novaChave.trim();
    if (cfg.ativo && cfg.provedor === 'asaas' && !cfg.chaveApiFinal && !chave) {
      toast.error(t('pag.apiKeyRequired'));
      return;
    }
    if (cfg.ativo && !cfg.aceitaPix && !cfg.aceitaCartao) {
      toast.error(t('pag.atLeastOne'));
      return;
    }
    const pctSinal = percentualSinalDe(sinalTexto);
    if (cfg.permiteSinal && pctSinal == null) {
      setErroSinal(t('pag.sinalInvalid'));
      return;
    }
    setSaving(true);
    try {
      // 1) Chave nova → Vault + webhook (no servidor). Precisa vir antes de
      //    ativar, para o gateway nunca ficar ativo sem chave.
      if (chave && cfg.provedor === 'asaas') {
        const r = await pagamentosRepo.salvarChaveAsaas(clinicaAtivaId, cfg.ambiente, chave);
        if (!r.ok) {
          toast.error(errMsg(r.code, r.message));
          return;
        }
        setNovaChave('');
      }
      const { chaveApiFinal: _f, webhookRegistradoEm: _w, ...rest } = cfg;
      const saved = await pagamentosRepo.saveConfig(clinicaAtivaId, {
        ...rest,
        // Sinal desligado: guarda o último válido (ou o que já estava).
        percentualSinal: pctSinal ?? cfg.percentualSinal ?? 50,
      });
      const { clinicaId: _omit, ...savedRest } = saved;
      setCfg(savedRest);
      setSinalTexto(String(savedRest.percentualSinal ?? 50));
      toast.success(t('pag.saved'));
    } catch (e: any) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    if (!clinicaAtivaId) return;
    const ok = await confirmar({
      variant: 'danger',
      title: t('pag.removeKeyTitle'),
      message: t('pag.removeKeyDesc'),
      confirmLabel: t('common.remover'),
    });
    if (!ok) return;
    setRemoving(true);
    try {
      const r = await pagamentosRepo.removerChaveAsaas(clinicaAtivaId);
      if (!r.ok) {
        toast.error(errMsg(r.code, r.message));
        return;
      }
      setCfg((prev) => ({ ...prev, ativo: false, chaveApiFinal: null, webhookRegistradoEm: null }));
      toast.success(t('pag.keyRemoved'));
    } finally {
      setRemoving(false);
    }
  };

  if (loading) return <Loading />;

  const sinal = percentualSinalDe(sinalTexto) ?? cfg.percentualSinal ?? 50;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate('/admin/configuracoes')} title={t('cfg.scPayments')} subtitle={t('pag.subtitle')} />

      <div className="flex flex-col gap-8">
        {/* Como funciona */}
        <div className="flex items-start gap-3 rounded-2xl bg-soft-gold p-4">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <p className="text-sm text-ink">{t('pag.infoNote')}</p>
        </div>

        <SecaoForm eyebrow={t('pag.eyebrowGateway')} titulo={t('pag.gatewayTitle')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <LinhaInterruptor
              icone={<Wallet />}
              titulo={t('pag.active')}
              descricao={cfg.ativo ? t('pag.activeOn') : t('pag.activeOff')}
              ligado={cfg.ativo}
              onToggle={() => set('ativo', !cfg.ativo)}
            />
            <div className="flex flex-col gap-4 border-t border-divider p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="pag-provedor">{t('pag.provider')}</label>
                  <select
                    id="pag-provedor"
                    className="input-field"
                    value={cfg.provedor}
                    onChange={(e) => set('provedor', e.target.value as PagamentoProvedor)}
                  >
                    {PROVEDORES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.value === 'manual' ? t('pag.providerManual') : p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="pag-ambiente">{t('pag.environment')}</label>
                  <select
                    id="pag-ambiente"
                    className="input-field"
                    value={cfg.ambiente}
                    onChange={(e) => set('ambiente', e.target.value as PagamentoConfigModel['ambiente'])}
                  >
                    <option value="sandbox">{t('pag.sandbox')}</option>
                    <option value="producao">{t('pag.production')}</option>
                  </select>
                </div>
              </div>

              {/* Chave já guardada: só o final aparece */}
              {cfg.chaveApiFinal && (
                <div className="flex items-center gap-3 rounded-xl border border-divider px-4 py-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-status-success" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-primary">
                      {t('pag.keySaved')} <span className="text-ink">•••• {cfg.chaveApiFinal}</span>
                    </p>
                    <p className="text-sm text-ink-muted">
                      {cfg.webhookRegistradoEm
                        ? `${t('pag.webhookOk')} ${dateTimeBR(cfg.webhookRegistradoEm)}`
                        : t('pag.webhookMissing')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveKey}
                    disabled={removing}
                    className="icon-btn text-status-error hover:text-status-error disabled:opacity-40"
                    aria-label={t('pag.removeKey')}
                    title={t('pag.removeKey')}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              )}

              <div>
                <Input
                  label={cfg.chaveApiFinal ? t('pag.apiKeyReplace') : t('pag.apiKey')}
                  type="password"
                  value={novaChave}
                  onChange={(e) => setNovaChave(e.target.value)}
                  placeholder={cfg.chaveApiFinal ? `•••• ${cfg.chaveApiFinal}` : t('pag.apiKeyPlaceholder')}
                  autoComplete="off"
                  disabled={cfg.provedor !== 'asaas'}
                />
                {cfg.provedor !== 'asaas' && cfg.provedor !== 'manual' && (
                  <p className="mt-1 text-sm text-ink-muted">{t('pag.onlyAsaas')}</p>
                )}
              </div>
              <Input
                label={t('pag.publicKey')}
                value={cfg.chavePublica ?? ''}
                onChange={(e) => set('chavePublica', e.target.value)}
                placeholder={t('pag.publicKeyPlaceholder')}
                autoComplete="off"
              />
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('pag.eyebrowMethods')} titulo={t('pag.acceptedMethods')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <li>
              <LinhaInterruptor icone={<PixIcon />} titulo="Pix" ligado={cfg.aceitaPix} onToggle={() => set('aceitaPix', !cfg.aceitaPix)} />
            </li>
            <li>
              <LinhaInterruptor
                icone={<CreditCard />}
                titulo={t('forma.cartao_credito')}
                ligado={cfg.aceitaCartao}
                onToggle={() => set('aceitaCartao', !cfg.aceitaCartao)}
              />
            </li>
          </ul>
        </SecaoForm>

        <SecaoForm eyebrow={t('pag.eyebrowSinal')} titulo={t('pag.sinalTitle')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <LinhaInterruptor
              titulo={t('pag.allowSinal')}
              descricao={cfg.permiteSinal ? `${t('pag.sinalHintA')} ${sinal}% ${t('pag.sinalHintB')}` : undefined}
              ligado={cfg.permiteSinal}
              onToggle={() => set('permiteSinal', !cfg.permiteSinal)}
            />
            {cfg.permiteSinal && (
              <div className="border-t border-divider p-4">
                <div className="w-56 max-w-full">
                  <Input
                    label={t('pag.sinalPercent')}
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    inputMode="numeric"
                    value={sinalTexto}
                    onChange={(e) => {
                      setSinalTexto(e.target.value);
                      setErroSinal(undefined);
                    }}
                    error={erroSinal}
                  />
                </div>
              </div>
            )}
          </div>
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('common.cancelar')}
        </Button>
        <Button loading={saving} onClick={handleSave}>
          {t('common.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
