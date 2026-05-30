import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CreditCard,
  DollarSign,
  Percent,
  Save,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';

export default function AdminTaxasFinanceirasPage() {
  const navigate = useNavigate();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(!config.loaded);
  const [saving, setSaving] = useState(false);
  const [taxaDebito, setTaxaDebito] = useState(config.taxaDebito);
  const [taxaCredito, setTaxaCredito] = useState(config.taxaCredito);
  const [taxaCreditoParcelado, setTaxaCreditoParcelado] = useState(config.taxaCreditoParcelado);
  const [taxaPix, setTaxaPix] = useState(config.taxaPix);
  const [descontoMaximo, setDescontoMaximo] = useState(config.descontoMaximoPercentual);

  useEffect(() => {
    if (config.loaded) return;
    config.loadConfig(clinicaAtivaId).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!config.loaded) return;
    setTaxaDebito(config.taxaDebito);
    setTaxaCredito(config.taxaCredito);
    setTaxaCreditoParcelado(config.taxaCreditoParcelado);
    setTaxaPix(config.taxaPix);
    setDescontoMaximo(config.descontoMaximoPercentual);
    setLoading(false);
  }, [config.loaded]);

  const handleSave = async () => {
    if (descontoMaximo < 0 || descontoMaximo > 100) {
      toast.error('Desconto máximo deve estar entre 0 e 100%.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        taxa_debito: taxaDebito,
        taxa_credito: taxaCredito,
        taxa_credito_parcelado: taxaCreditoParcelado,
        taxa_pix: taxaPix,
        desconto_maximo_percentual: descontoMaximo,
      };
      if (config.id == null) {
        toast.error('Configurações da clínica ainda não inicializadas. Salve em Configurações primeiro.');
        return;
      }
      const { error } = await supabase
        .from('configuracoes_clinica')
        .update(payload)
        .eq('id', config.id);
      if (error) throw error;
      await config.loadConfig(clinicaAtivaId);
      toast.success('Taxas atualizadas.');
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
        title="Taxas Financeiras"
        subtitle="Tarifas de cartão e PIX, e limite de desconto"
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/admin/configuracoes')}
          >
            Voltar
          </Button>
        }
      />

      <Card className="mb-4">
        <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
          <CreditCard className="h-5 w-5" /> Cartões e PIX
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          <Input
            label="Cartão de Débito"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaDebito}
            onChange={(e) => setTaxaDebito(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
            hint="% descontado por transação"
          />
          <Input
            label="Cartão de Crédito à vista"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaCredito}
            onChange={(e) => setTaxaCredito(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
          />
          <Input
            label="Cartão de Crédito parcelado"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaCreditoParcelado}
            onChange={(e) => setTaxaCreditoParcelado(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
            hint="Quando parcelado (>1x)"
          />
          <Input
            label="PIX"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaPix}
            onChange={(e) => setTaxaPix(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
          />
        </div>
      </Card>

      <Card className="mb-6">
        <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
          <DollarSign className="h-5 w-5" /> Desconto em agendamentos
        </h3>
        <Input
          label="Desconto máximo permitido"
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={descontoMaximo}
          onChange={(e) => setDescontoMaximo(Number(e.target.value) || 0)}
          rightIcon={<Percent className="h-3.5 w-3.5" />}
          hint="100% = sem limite. Aplica-se ao diálogo de pagamento."
        />
      </Card>

      <div className="flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/configuracoes')}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          Salvar taxas
        </Button>
      </div>
    </div>
  );
}
