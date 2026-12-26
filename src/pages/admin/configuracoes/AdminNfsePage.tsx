import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { nfseRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { NfseConfigModel, NfseNotaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { EmptyState } from '@/components/common/EmptyState';
import { Loading } from '@/components/common/Loading';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { mascaraCnpj, moeda, dataBR } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Nfe = iconeSistema('nfe');
const Informacoes = iconeSistema('informacoes');

// Item 5.2: a nota sai pela conta Asaas da clínica (a de pagamentos).
const PROVEDORES = [
  { value: 'asaas', key: 'nfse.providerAsaas' },
  { value: 'manual', key: 'nfse.providerManual' },
];
const REGIMES = [
  { value: 'simples_nacional', label: 'Simples Nacional' },
  { value: 'mei', label: 'MEI' },
  { value: 'lucro_presumido', label: 'Lucro Presumido' },
  { value: 'lucro_real', label: 'Lucro Real' },
];
const STATUS: Record<string, { key: string; tone: 'success' | 'warning' | 'error' | 'info' | 'neutral' }> = {
  pendente: { key: 'nfse.statusPendente', tone: 'warning' },
  processando: { key: 'nfse.statusProcessando', tone: 'info' },
  emitida: { key: 'nfse.statusEmitida', tone: 'success' },
  erro: { key: 'nfse.statusErro', tone: 'error' },
  cancelada: { key: 'nfse.statusCancelada', tone: 'error' },
};

const DEFAULT_CFG: Omit<NfseConfigModel, 'clinicaId'> = {
  ativo: false,
  provedor: 'asaas',
  ambiente: 'homologacao',
  razaoSocial: '',
  cnpj: '',
  inscricaoMunicipal: '',
  regimeTributario: 'simples_nacional',
  codigoServico: '',
  aliquotaIss: 0,
  descricaoPadrao: '',
  reterIss: false,
  servicoMunicipalId: '',
  servicoMunicipalNome: '',
};

export default function AdminNfsePage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [cfg, setCfg] = useState<Omit<NfseConfigModel, 'clinicaId'>>(DEFAULT_CFG);
  const [notas, setNotas] = useState<NfseNotaModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    let cancel = false;
    setLoading(true);
    Promise.all([
      nfseRepo.getConfig(clinicaAtivaId),
      nfseRepo.listNotas(clinicaAtivaId),
    ])
      .then(([c, ns]) => {
        if (cancel) return;
        if (c) {
          const { clinicaId: _omit, ...rest } = c;
          // Provedores antigos (Focus, NFe.io, eNotas) nunca emitiram: viram Asaas.
          setCfg({ ...rest, provedor: rest.provedor === 'manual' ? 'manual' : 'asaas' });
        }
        setNotas(ns);
      })
      .catch((e: unknown) => falhou(e))
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [clinicaAtivaId, t, falhou]);

  const set = <K extends keyof typeof cfg>(key: K, value: (typeof cfg)[K]) =>
    setCfg((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    if (!clinicaAtivaId) return;
    setSaving(true);
    try {
      await nfseRepo.saveConfig(clinicaAtivaId, cfg);
      toast.success(t('nfse.saved'));
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/configuracoes')} title={t('nfse.title')} subtitle={t('nfse.subtitle')} />

      <div className="flex flex-col gap-8">
        <div className="flex items-start gap-3 rounded-2xl bg-soft-gold p-4">
          <Informacoes className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <p className="text-sm text-ink">{t('nfse.infoNote')}</p>
        </div>

        <SecaoForm eyebrow={t('nfse.eyebrowIntegration')} titulo={t('nfse.integrationTitle')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <LinhaInterruptor
              icone={<Nfe />}
              titulo={t('nfse.active')}
              descricao={cfg.ativo ? t('nfse.activeOn') : t('nfse.activeOff')}
              ligado={cfg.ativo}
              onToggle={() => set('ativo', !cfg.ativo)}
            />
            <div className="grid gap-4 border-t border-divider p-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="nfse-provedor">{t('nfse.provider')}</label>
                <select id="nfse-provedor" className="input-field" value={cfg.provedor} onChange={(e) => set('provedor', e.target.value)}>
                  {PROVEDORES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {t(p.key)}
                    </option>
                  ))}
                </select>
              </div>
              {cfg.provedor === 'asaas' ? (
                <p className="self-end text-sm text-ink-muted">{t('nfse.asaasEnvNote')}</p>
              ) : (
                <div>
                  <label className="label" htmlFor="nfse-ambiente">{t('gatewayPagamento.environment')}</label>
                  <select
                    id="nfse-ambiente"
                    className="input-field"
                    value={cfg.ambiente}
                    onChange={(e) => set('ambiente', e.target.value as NfseConfigModel['ambiente'])}
                  >
                    <option value="homologacao">{t('nfse.homolog')}</option>
                    <option value="producao">{t('gatewayPagamento.production')}</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('nfse.eyebrowCompany')} titulo={t('nfse.companyTitle')}>
          <div className="grid gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input label={t('nfse.companyName')} value={cfg.razaoSocial ?? ''} onChange={(e) => set('razaoSocial', e.target.value)} />
            </div>
            <Input
              label="CNPJ"
              value={mascaraCnpj(cfg.cnpj ?? '')}
              onChange={(e) => set('cnpj', mascaraCnpj(e.target.value))}
              placeholder="00.000.000/0000-00"
              inputMode="numeric"
            />
            <Input label={t('nfse.municipalReg')} value={cfg.inscricaoMunicipal ?? ''} onChange={(e) => set('inscricaoMunicipal', e.target.value)} />
            <div className="sm:col-span-2">
              <label className="label" htmlFor="nfse-regime">{t('nfse.taxRegime')}</label>
              <select id="nfse-regime" className="input-field" value={cfg.regimeTributario ?? ''} onChange={(e) => set('regimeTributario', e.target.value)}>
                {REGIMES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('nfse.eyebrowService')} titulo={t('nfse.serviceTitle')}>
          <div className="grid gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-2">
            <Input
              label={t('nfse.serviceCode')}
              value={cfg.codigoServico ?? ''}
              onChange={(e) => set('codigoServico', e.target.value)}
              placeholder={t('nfse.serviceCodePlaceholder')}
            />
            <Input
              label={t('nfse.issRate')}
              type="number"
              step="0.01"
              inputMode="decimal"
              value={String(cfg.aliquotaIss ?? 0)}
              onChange={(e) => set('aliquotaIss', Number(e.target.value) || 0)}
            />
            <div className="sm:col-span-2">
              <Input
                label={t('nfse.serviceName')}
                value={cfg.servicoMunicipalNome ?? ''}
                onChange={(e) => set('servicoMunicipalNome', e.target.value)}
                placeholder={t('nfse.serviceNamePlaceholder')}
              />
            </div>
            <div className="sm:col-span-2">
              <Input
                label={t('nfse.serviceId')}
                value={cfg.servicoMunicipalId ?? ''}
                onChange={(e) => set('servicoMunicipalId', e.target.value)}
                hint={t('nfse.serviceIdHint')}
              />
            </div>
            <div className="sm:col-span-2 overflow-hidden rounded-xl border border-divider">
              <LinhaInterruptor
                icone={<Nfe />}
                titulo={t('nfse.retainIss')}
                descricao={cfg.reterIss ? t('nfse.retainIssOn') : t('nfse.retainIssOff')}
                ligado={cfg.reterIss}
                onToggle={() => set('reterIss', !cfg.reterIss)}
              />
            </div>
            <div className="sm:col-span-2">
              <Textarea
                label={t('nfse.defaultDesc')}
                value={cfg.descricaoPadrao ?? ''}
                onChange={(e) => set('descricaoPadrao', e.target.value)}
                placeholder={t('nfse.defaultDescPlaceholder')}
              />
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('nfse.eyebrowHistory')} titulo={t('nfse.issued')}>
          {notas.length === 0 ? (
            <EmptyState icon={<Nfe />} title={t('nfse.noneIssued')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {notas.map((n) => {
                const st = STATUS[n.status];
                const conteudo = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-lg font-bold leading-snug text-primary">
                        {n.clienteNome ?? t('comum.naoInformado')}
                      </p>
                      <p className="text-sm text-ink-muted">
                        {dataBR(n.criadoEm)}
                        {n.numero ? ` · ${t('nfse.numberShort')} ${n.numero}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="num font-semibold text-ink">{moeda(n.valor)}</span>
                      <Badge tone={st?.tone ?? 'neutral'}>{st ? t(st.key) : n.status}</Badge>
                    </div>
                    {n.urlPdf && <ExternalLink className="h-5 w-5 shrink-0 text-accent" />}
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.urlPdf ? (
                      <a
                        href={n.urlPdf}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 px-4 py-3 transition-colors duration-fast hover:bg-bg"
                        aria-label={`${t('nfse.openPdf')} ${n.numero ?? ''}`}
                      >
                        {conteudo}
                      </a>
                    ) : (
                      <div className="flex items-center gap-3 px-4 py-3">{conteudo}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button loading={saving} onClick={handleSave}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
