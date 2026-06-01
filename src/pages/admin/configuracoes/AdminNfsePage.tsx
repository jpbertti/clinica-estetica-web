import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, FileCheck2, Info, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { nfseRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { NfseConfigModel, NfseNotaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { currency, dateBR } from '@/utils/format';

const PROVEDORES = [
  { value: 'focus_nfe', label: 'Focus NFe' },
  { value: 'nfe_io', label: 'NFe.io' },
  { value: 'enotas', label: 'eNotas' },
  { value: 'manual', label: 'Manual (sem integração)' },
];
const REGIMES = [
  { value: 'simples_nacional', label: 'Simples Nacional' },
  { value: 'mei', label: 'MEI' },
  { value: 'lucro_presumido', label: 'Lucro Presumido' },
  { value: 'lucro_real', label: 'Lucro Real' },
];
const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente', processando: 'Processando', emitida: 'Emitida', erro: 'Erro', cancelada: 'Cancelada',
};

const DEFAULT_CFG: Omit<NfseConfigModel, 'clinicaId'> = {
  ativo: false,
  provedor: 'focus_nfe',
  ambiente: 'homologacao',
  razaoSocial: '',
  cnpj: '',
  inscricaoMunicipal: '',
  regimeTributario: 'simples_nacional',
  codigoServico: '',
  aliquotaIss: 0,
  descricaoPadrao: '',
};

export default function AdminNfsePage() {
  const navigate = useNavigate();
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
      nfseRepo.listNotas(clinicaAtivaId).catch(() => []),
    ])
      .then(([c, ns]) => {
        if (cancel) return;
        if (c) {
          const { clinicaId: _omit, ...rest } = c;
          setCfg(rest);
        }
        setNotas(ns);
      })
      .catch((e: any) => toast.error(e?.message ?? 'Erro ao carregar.'))
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [clinicaAtivaId]);

  const set = <K extends keyof typeof cfg>(key: K, value: (typeof cfg)[K]) =>
    setCfg((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    if (!clinicaAtivaId) return;
    setSaving(true);
    try {
      await nfseRepo.saveConfig(clinicaAtivaId, cfg);
      toast.success('Configuração de NFS-e salva.');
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
        title="NFS-e (Nota Fiscal de Serviço)"
        subtitle="Configuração fiscal da clínica"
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
          Configure aqui os dados fiscais. A <strong>emissão automática</strong> depende da função de
          emissão do provedor (token nas variáveis de ambiente seguras) — pendente de implantação em produção.
          No modo <strong>homologação</strong> as notas são de teste.
        </p>
      </Card>

      <Card className="space-y-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={cfg.ativo} onChange={(e) => set('ativo', e.target.checked)} className="h-4 w-4" />
          <span className="font-semibold text-primary">Emissão de NFS-e ativa</span>
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label">Provedor</label>
            <select className="input-field" value={cfg.provedor} onChange={(e) => set('provedor', e.target.value)}>
              {PROVEDORES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Ambiente</label>
            <select className="input-field" value={cfg.ambiente} onChange={(e) => set('ambiente', e.target.value as NfseConfigModel['ambiente'])}>
              <option value="homologacao">Homologação (teste)</option>
              <option value="producao">Produção</option>
            </select>
          </div>
          <Input label="Razão social" value={cfg.razaoSocial ?? ''} onChange={(e) => set('razaoSocial', e.target.value)} />
          <Input label="CNPJ" value={cfg.cnpj ?? ''} onChange={(e) => set('cnpj', e.target.value)} placeholder="00.000.000/0000-00" />
          <Input label="Inscrição municipal" value={cfg.inscricaoMunicipal ?? ''} onChange={(e) => set('inscricaoMunicipal', e.target.value)} />
          <div>
            <label className="label">Regime tributário</label>
            <select className="input-field" value={cfg.regimeTributario ?? ''} onChange={(e) => set('regimeTributario', e.target.value)}>
              {REGIMES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <Input label="Código do serviço (LC 116)" value={cfg.codigoServico ?? ''} onChange={(e) => set('codigoServico', e.target.value)} placeholder="Ex.: 0601" />
          <Input
            label="Alíquota ISS (%)"
            type="number"
            step="0.01"
            value={String(cfg.aliquotaIss ?? 0)}
            onChange={(e) => set('aliquotaIss', Number(e.target.value) || 0)}
          />
        </div>

        <Textarea
          label="Descrição padrão do serviço"
          value={cfg.descricaoPadrao ?? ''}
          onChange={(e) => set('descricaoPadrao', e.target.value)}
          placeholder="Ex.: Procedimento estético"
        />
      </Card>

      <div className="mt-6">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg text-primary">
          <FileCheck2 className="h-5 w-5 text-accent" /> Notas emitidas
        </h2>
        {notas.length === 0 ? (
          <Card><p className="text-sm text-ink-muted">Nenhuma nota emitida ainda.</p></Card>
        ) : (
          <Card className="!p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Número</th>
                </tr>
              </thead>
              <tbody>
                {notas.map((n) => (
                  <tr key={n.id} className="border-b border-divider last:border-b-0">
                    <td className="px-4 py-3">{dateBR(n.criadoEm)}</td>
                    <td className="px-4 py-3">{n.clienteNome ?? '—'}</td>
                    <td className="px-4 py-3 text-right">{currency(n.valor)}</td>
                    <td className="px-4 py-3">{STATUS_LABEL[n.status] ?? n.status}</td>
                    <td className="px-4 py-3">
                      {n.urlPdf ? (
                        <a href={n.urlPdf} target="_blank" rel="noreferrer" className="text-primary underline">{n.numero ?? 'PDF'}</a>
                      ) : (n.numero ?? '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </div>
  );
}
