import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CreditCard, Info, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { pagamentosRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { PagamentoConfigModel, PagamentoProvedor } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';

const PROVEDORES: { value: PagamentoProvedor; label: string }[] = [
  { value: 'asaas', label: 'Asaas' },
  { value: 'pagarme', label: 'Pagar.me' },
  { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'stripe', label: 'Stripe' },
  { value: 'manual', label: 'Manual (sem gateway)' },
];

const DEFAULT_CFG: Omit<PagamentoConfigModel, 'clinicaId'> = {
  ativo: false,
  provedor: 'asaas',
  ambiente: 'sandbox',
  chaveApi: '',
  chavePublica: '',
  aceitaPix: true,
  aceitaCartao: true,
  permiteSinal: false,
  percentualSinal: 50,
};

export default function AdminPagamentosPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [cfg, setCfg] = useState<Omit<PagamentoConfigModel, 'clinicaId'>>(DEFAULT_CFG);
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
      .catch((e: any) => toast.error(e?.message ?? 'Erro ao carregar.'))
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [clinicaAtivaId]);

  const set = <K extends keyof typeof cfg>(key: K, value: (typeof cfg)[K]) =>
    setCfg((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    if (!clinicaAtivaId) return;
    if (cfg.ativo && cfg.provedor !== 'manual' && !cfg.chaveApi?.trim()) {
      toast.error('Informe a chave de API do provedor para ativar o pagamento online.');
      return;
    }
    if (cfg.ativo && !cfg.aceitaPix && !cfg.aceitaCartao) {
      toast.error('Habilite ao menos um meio de pagamento (Pix ou cartão).');
      return;
    }
    setSaving(true);
    try {
      await pagamentosRepo.saveConfig(clinicaAtivaId, {
        ...cfg,
        percentualSinal: Math.min(Math.max(cfg.percentualSinal || 0, 1), 100),
      });
      toast.success('Configuração de pagamento salva.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Pagamentos online"
        subtitle="Gateway de pagamento da clínica"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate('/admin/configuracoes')}>
              Voltar
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              Salvar
            </Button>
          </div>
        }
      />

      <Card className="mb-4 flex items-start gap-3 border border-accent/40 bg-accent/5">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <p className="text-sm text-ink-muted">
          Cada clínica usa a <strong>própria conta</strong> no gateway. Crie sua conta no provedor,
          gere a <strong>chave de API</strong> e cole abaixo — os pagamentos caem direto na sua conta.
          A chave fica protegida (somente o admin da clínica a acessa). No ambiente
          <strong> sandbox</strong> nada é cobrado de verdade. A cobrança real depende da função de
          checkout do provedor (implantação em produção).
        </p>
      </Card>

      <Card className="space-y-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={cfg.ativo} onChange={(e) => set('ativo', e.target.checked)} className="h-4 w-4 accent-primary" />
          <span className="font-semibold text-primary">Pagamento online ativo</span>
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label">Provedor (gateway)</label>
            <select className="input-field" value={cfg.provedor} onChange={(e) => set('provedor', e.target.value as PagamentoProvedor)}>
              {PROVEDORES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Ambiente</label>
            <select className="input-field" value={cfg.ambiente} onChange={(e) => set('ambiente', e.target.value as PagamentoConfigModel['ambiente'])}>
              <option value="sandbox">Sandbox (teste)</option>
              <option value="producao">Produção</option>
            </select>
          </div>
          <Input
            label="Chave de API (secret)"
            type="password"
            value={cfg.chaveApi ?? ''}
            onChange={(e) => set('chaveApi', e.target.value)}
            placeholder="Token secreto do provedor"
            autoComplete="off"
          />
          <Input
            label="Chave pública (opcional)"
            value={cfg.chavePublica ?? ''}
            onChange={(e) => set('chavePublica', e.target.value)}
            placeholder="Publishable key"
            autoComplete="off"
          />
        </div>

        <div>
          <label className="label">Meios de pagamento aceitos</label>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cfg.aceitaPix} onChange={(e) => set('aceitaPix', e.target.checked)} className="h-4 w-4 accent-primary" />
              <span className="font-semibold text-primary">PIX</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cfg.aceitaCartao} onChange={(e) => set('aceitaCartao', e.target.checked)} className="h-4 w-4 accent-primary" />
              <span className="font-semibold text-primary">Cartão de crédito</span>
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-divider p-3">
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={cfg.permiteSinal} onChange={(e) => set('permiteSinal', e.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="font-semibold text-primary">Permitir pagamento de sinal (parcial)</span>
          </label>
          {cfg.permiteSinal && (
            <div className="mt-3 max-w-[220px]">
              <Input
                label="Percentual do sinal (%)"
                type="number"
                min="1"
                max="100"
                step="1"
                value={String(cfg.percentualSinal ?? 50)}
                onChange={(e) => set('percentualSinal', Number(e.target.value) || 0)}
              />
              <p className="mt-1 text-xs text-ink-muted">
                O cliente poderá escolher pagar {Math.min(Math.max(cfg.percentualSinal || 0, 1), 100)}% como
                sinal e o restante na clínica.
              </p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
