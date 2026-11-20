import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, Save, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { pagamentosRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { PagamentoConfigModel, PagamentoProvedor } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { confirmar } from '@/components/dialogs/ConfirmDialog';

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
      })
      .catch((e: any) => toast.error(e?.message ?? t('pag.loadError')))
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaAtivaId]);

  const set = <K extends keyof typeof cfg>(key: K, value: (typeof cfg)[K]) =>
    setCfg((prev) => ({ ...prev, [key]: value }));

  const errMsg = (code?: string, message?: string) => {
    const known = ['invalid_key', 'webhook_error', 'forbidden'];
    if (code && known.includes(code)) return t(`pag.err.${code}`) + (code === 'webhook_error' && message ? ` (${message})` : '');
    return message ?? t('common.saveError');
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
        percentualSinal: Math.min(Math.max(cfg.percentualSinal || 0, 1), 100),
      });
      const { clinicaId: _omit, ...savedRest } = saved;
      setCfg(savedRest);
      toast.success(t('pag.saved'));
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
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

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={() => navigate('/admin/configuracoes')}
        title={t('cfg.scPayments')}
        subtitle={t('pag.subtitle')}
        actions={
          <div className="flex items-center gap-2">
            <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              {t('common.salvar')}
            </Button>
          </div>
        }
      />

      <Card className="mb-4 flex items-start gap-3 border border-accent/40 bg-accent/5">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <p className="text-sm text-ink-muted">
          {t('pag.infoNote')}
        </p>
      </Card>

      <Card className="space-y-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={cfg.ativo} onChange={(e) => set('ativo', e.target.checked)} className="h-4 w-4 accent-primary" />
          <span className="font-semibold text-primary">{t('pag.active')}</span>
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label">{t('pag.provider')}</label>
            <select className="input-field" value={cfg.provedor} onChange={(e) => set('provedor', e.target.value as PagamentoProvedor)}>
              {PROVEDORES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.value === 'manual' ? t('pag.providerManual') : p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t('pag.environment')}</label>
            <select className="input-field" value={cfg.ambiente} onChange={(e) => set('ambiente', e.target.value as PagamentoConfigModel['ambiente'])}>
              <option value="sandbox">{t('pag.sandbox')}</option>
              <option value="producao">{t('pag.production')}</option>
            </select>
          </div>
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
              <p className="mt-1 text-xs text-ink-muted">{t('pag.onlyAsaas')}</p>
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

        {cfg.chaveApiFinal && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider p-3">
            <div className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-status-success" />
              <div>
                <p className="font-semibold text-primary">
                  {t('pag.keySaved')} •••• {cfg.chaveApiFinal}
                </p>
                <p className="text-xs text-ink-muted">
                  {cfg.webhookRegistradoEm
                    ? `${t('pag.webhookOk')} ${new Date(cfg.webhookRegistradoEm).toLocaleString()}`
                    : t('pag.webhookMissing')}
                </p>
              </div>
            </div>
            <Button variant="text" leftIcon={<Trash2 className="h-4 w-4" />} loading={removing} onClick={handleRemoveKey}>
              {t('pag.removeKey')}
            </Button>
          </div>
        )}

        <div>
          <label className="label">{t('pag.acceptedMethods')}</label>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cfg.aceitaPix} onChange={(e) => set('aceitaPix', e.target.checked)} className="h-4 w-4 accent-primary" />
              <span className="font-semibold text-primary">PIX</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cfg.aceitaCartao} onChange={(e) => set('aceitaCartao', e.target.checked)} className="h-4 w-4 accent-primary" />
              <span className="font-semibold text-primary">{t('forma.cartao_credito')}</span>
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-divider p-3">
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={cfg.permiteSinal} onChange={(e) => set('permiteSinal', e.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="font-semibold text-primary">{t('pag.allowSinal')}</span>
          </label>
          {cfg.permiteSinal && (
            <div className="mt-3 max-w-[220px]">
              <Input
                label={t('pag.sinalPercent')}
                type="number"
                min="1"
                max="100"
                step="1"
                value={String(cfg.percentualSinal ?? 50)}
                onChange={(e) => set('percentualSinal', Number(e.target.value) || 0)}
              />
              <p className="mt-1 text-xs text-ink-muted">
                {t('pag.sinalHintA')} {Math.min(Math.max(cfg.percentualSinal || 0, 1), 100)}% {t('pag.sinalHintB')}
              </p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
