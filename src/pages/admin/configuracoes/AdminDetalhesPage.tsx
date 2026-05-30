import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Accessibility,
  Baby,
  Banknote,
  Car,
  Clock,
  CreditCard,
  Facebook,
  Instagram,
  Linkedin,
  MapPin,
  Music2,
  Plus,
  QrCode,
  Save,
  Trash2,
  Wifi,
  Youtube,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  useAppConfig,
  type Comodidades,
  type FormasPagamento,
  type RedeSocial,
} from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';

const COMODIDADES: Array<{ key: keyof Comodidades; label: string; icon: any }> = [
  { key: 'wifi', label: 'Wi-Fi', icon: Wifi },
  { key: 'estacionamento', label: 'Estacionamento', icon: Car },
  { key: 'acessibilidade', label: 'Acessibilidade', icon: Accessibility },
  { key: 'atendimento_crianca', label: 'Atendimento a crianças', icon: Baby },
];

const PAGAMENTOS: Array<{ key: keyof FormasPagamento; label: string; icon: any }> = [
  { key: 'pix', label: 'PIX', icon: QrCode },
  { key: 'debito', label: 'Cartão de débito', icon: CreditCard },
  { key: 'credito', label: 'Cartão de crédito', icon: CreditCard },
  { key: 'dinheiro', label: 'Dinheiro', icon: Banknote },
];

export const REDES_OPCOES: Array<{ value: string; label: string; icon: any }> = [
  { value: 'instagram', label: 'Instagram', icon: Instagram },
  { value: 'facebook', label: 'Facebook', icon: Facebook },
  { value: 'tiktok', label: 'TikTok', icon: Music2 },
  { value: 'youtube', label: 'YouTube', icon: Youtube },
  { value: 'linkedin', label: 'LinkedIn', icon: Linkedin },
];

export default function AdminDetalhesPage() {
  const navigate = useNavigate();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(!config.loaded);
  const [saving, setSaving] = useState(false);

  const [sobre, setSobre] = useState(config.sobre ?? '');
  const [comodidades, setComodidades] = useState<Comodidades>(config.comodidades ?? {});
  const [formasPagamento, setFormasPagamento] = useState<FormasPagamento>(
    config.formasPagamento ?? {}
  );
  const [redes, setRedes] = useState<RedeSocial[]>(config.redesSociais ?? []);

  useEffect(() => {
    if (config.loaded) return;
    config.loadConfig(clinicaAtivaId).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!config.loaded) return;
    setSobre(config.sobre ?? '');
    setComodidades(config.comodidades ?? {});
    setFormasPagamento(config.formasPagamento ?? {});
    setRedes(config.redesSociais ?? []);
    setLoading(false);
  }, [config.loaded]);

  const toggleComodidade = (k: keyof Comodidades) =>
    setComodidades((c) => {
      const next = { ...c, [k]: !c[k] };
      // Ao desativar o estacionamento, zera a flag de pago.
      if (k === 'estacionamento' && !next.estacionamento) next.estacionamento_pago = false;
      return next;
    });
  const setEstacionamentoPago = (pago: boolean) =>
    setComodidades((c) => ({ ...c, estacionamento_pago: pago }));
  const togglePagamento = (k: keyof FormasPagamento) =>
    setFormasPagamento((c) => ({ ...c, [k]: !c[k] }));

  const addRede = () => setRedes((r) => [...r, { rede: 'instagram', handle: '' }]);
  const updateRede = (i: number, patch: Partial<RedeSocial>) =>
    setRedes((r) => r.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  const removeRede = (i: number) => setRedes((r) => r.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    if (!clinicaAtivaId) {
      toast.error('Nenhuma clínica ativa selecionada.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sobre: sobre.trim() || null,
        comodidades,
        formas_pagamento: formasPagamento,
        redes_sociais: redes
          .map((r) => ({ rede: r.rede, handle: r.handle.trim().replace(/^@/, '') }))
          .filter((r) => r.handle),
      };

      if (config.id == null) {
        const { error } = await supabase
          .from('configuracoes_clinica')
          .insert({ clinica_id: clinicaAtivaId, nome_comercial: config.nomeComercial || 'Clínica', ...payload });
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('configuracoes_clinica')
          .update(payload)
          .eq('id', config.id);
        if (error) throw error;
      }
      await config.loadConfig(clinicaAtivaId);
      toast.success('Detalhes salvos.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title="Detalhes da clínica"
        subtitle="Informações exibidas na aba “Detalhes” para os clientes"
        actions={
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            Salvar
          </Button>
        }
      />

      <div className="grid gap-6 md:grid-cols-2">
        {/* Sobre */}
        <Card className="md:col-span-2">
          <h3 className="mb-3 font-display text-lg text-primary">Sobre</h3>
          <textarea
            value={sobre}
            onChange={(e) => setSobre(e.target.value)}
            rows={4}
            className="input-field resize-none"
            placeholder="Conte a história, o diferencial e a proposta da clínica..."
          />
        </Card>

        {/* Comodidades */}
        <Card>
          <h3 className="mb-1 font-display text-lg text-primary">Comodidades</h3>
          <p className="mb-3 text-xs text-ink-muted">
            O que estiver habilitado aparece com ícone para o cliente.
          </p>
          <div className="space-y-2">
            {COMODIDADES.map(({ key, label, icon: Icon }) => (
              <div key={key}>
                <ToggleRow
                  icon={<Icon className="h-5 w-5" />}
                  label={label}
                  checked={!!comodidades[key]}
                  onToggle={() => toggleComodidade(key)}
                />
                {/* Sub-opção: estacionamento pago ou gratuito */}
                {key === 'estacionamento' && comodidades.estacionamento && (
                  <div className="ml-12 mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEstacionamentoPago(false)}
                      className={`flex-1 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
                        !comodidades.estacionamento_pago
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-divider bg-white text-ink-muted hover:border-primary/40'
                      }`}
                    >
                      Gratuito
                    </button>
                    <button
                      type="button"
                      onClick={() => setEstacionamentoPago(true)}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
                        comodidades.estacionamento_pago
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-divider bg-white text-ink-muted hover:border-primary/40'
                      }`}
                    >
                      <Banknote className="h-4 w-4" />
                      Pago
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>

        {/* Formas de pagamento */}
        <Card>
          <h3 className="mb-1 font-display text-lg text-primary">Formas de pagamento</h3>
          <p className="mb-3 text-xs text-ink-muted">
            Marque as formas aceitas para exibir aos clientes.
          </p>
          <div className="space-y-2">
            {PAGAMENTOS.map(({ key, label, icon: Icon }) => (
              <ToggleRow
                key={key}
                icon={<Icon className="h-5 w-5" />}
                label={label}
                checked={!!formasPagamento[key]}
                onToggle={() => togglePagamento(key)}
              />
            ))}
          </div>
        </Card>

        {/* Redes sociais */}
        <Card className="md:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-lg text-primary">Redes sociais</h3>
            <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={addRede}>
              Adicionar
            </Button>
          </div>
          {redes.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhuma rede adicionada.</p>
          ) : (
            <div className="space-y-3">
              {redes.map((r, i) => (
                <div key={i} className="flex flex-wrap items-end gap-3">
                  <div className="w-44">
                    <label className="label">Rede</label>
                    <select
                      value={r.rede}
                      onChange={(e) => updateRede(i, { rede: e.target.value })}
                      className="input-field"
                    >
                      {REDES_OPCOES.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-[180px] flex-1">
                    <Input
                      label="@ / usuário"
                      value={r.handle}
                      onChange={(e) => updateRede(i, { handle: e.target.value })}
                      placeholder="sua.clinica"
                    />
                  </div>
                  <button
                    onClick={() => removeRede(i)}
                    className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg text-status-error hover:bg-status-error/10"
                    aria-label="Remover"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Atalhos pra dados configurados em outras telas */}
        <Card className="md:col-span-2 bg-bg">
          <p className="mb-3 text-sm font-semibold text-primary">
            Também exibidos na aba “Detalhes” (configurados em outras telas):
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate('/admin/horarios')}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-primary shadow-card hover:bg-bg"
            >
              <Clock className="h-4 w-4" /> Horários de atendimento
            </button>
            <button
              onClick={() => navigate('/admin/configuracoes')}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-primary shadow-card hover:bg-bg"
            >
              <MapPin className="h-4 w-4" /> Endereço e contato
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ToggleRow({
  icon,
  label,
  checked,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-xl border border-divider bg-white p-3 text-left transition hover:bg-bg"
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          checked ? 'bg-primary/10 text-primary' : 'bg-bg text-ink-muted'
        }`}
      >
        {icon}
      </span>
      <span className={`flex-1 text-sm font-semibold ${checked ? 'text-primary' : 'text-ink-muted'}`}>
        {label}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-primary' : 'bg-divider'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}
