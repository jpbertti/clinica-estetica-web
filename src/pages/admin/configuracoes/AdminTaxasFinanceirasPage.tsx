import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CalendarX,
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
import { useT } from '@/i18n';

export default function AdminTaxasFinanceirasPage() {
  const navigate = useNavigate();
  const t = useT();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(!config.loaded);
  const [saving, setSaving] = useState(false);
  const [taxaDebito, setTaxaDebito] = useState(config.taxaDebito);
  const [taxaCredito, setTaxaCredito] = useState(config.taxaCredito);
  const [taxaCreditoParcelado, setTaxaCreditoParcelado] = useState(config.taxaCreditoParcelado);
  const [taxaPix, setTaxaPix] = useState(config.taxaPix);
  const [descontoMaximo, setDescontoMaximo] = useState(config.descontoMaximoPercentual);
  const [prazoCancelamento, setPrazoCancelamento] = useState(config.prazoCancelamentoHoras);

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
    setPrazoCancelamento(config.prazoCancelamentoHoras);
    setLoading(false);
  }, [config.loaded]);

  const handleSave = async () => {
    if (descontoMaximo < 0 || descontoMaximo > 100) {
      toast.error(t('taxa.discountRange'));
      return;
    }
    if (!Number.isInteger(prazoCancelamento) || prazoCancelamento < 0 || prazoCancelamento > 720) {
      toast.error(t('taxa.cancelRange'));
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
        prazo_cancelamento_horas: prazoCancelamento,
      };
      if (config.id == null) {
        toast.error(t('taxa.notInitialized'));
        return;
      }
      const { error } = await supabase
        .from('configuracoes_clinica')
        .update(payload)
        .eq('id', config.id);
      if (error) throw error;
      await config.loadConfig(clinicaAtivaId);
      toast.success(t('taxa.saved'));
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={t('taxa.title')}
        subtitle={t('taxa.subtitle')}
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/admin/configuracoes')}
          >
            {t('common.voltar')}
          </Button>
        }
      />

      <Card className="mb-4">
        <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
          <CreditCard className="h-5 w-5" /> {t('taxa.cardsPix')}
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          <Input
            label={t('taxa.debit')}
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaDebito}
            onChange={(e) => setTaxaDebito(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
            hint={t('taxa.perTransaction')}
          />
          <Input
            label={t('taxa.creditCash')}
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaCredito}
            onChange={(e) => setTaxaCredito(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
          />
          <Input
            label={t('taxa.creditInstallment')}
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxaCreditoParcelado}
            onChange={(e) => setTaxaCreditoParcelado(Number(e.target.value) || 0)}
            rightIcon={<Percent className="h-3.5 w-3.5" />}
            hint={t('taxa.whenInstallment')}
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
          <DollarSign className="h-5 w-5" /> {t('taxa.discountSection')}
        </h3>
        <Input
          label={t('taxa.maxDiscount')}
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={descontoMaximo}
          onChange={(e) => setDescontoMaximo(Number(e.target.value) || 0)}
          rightIcon={<Percent className="h-3.5 w-3.5" />}
          hint={t('taxa.maxDiscountHint')}
        />
      </Card>

      <Card className="mb-6">
        <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
          <CalendarX className="h-5 w-5" /> {t('taxa.cancelSection')}
        </h3>
        <Input
          label={t('taxa.cancelHours')}
          type="number"
          min="0"
          max="720"
          step="1"
          value={prazoCancelamento}
          onChange={(e) => setPrazoCancelamento(Math.trunc(Number(e.target.value) || 0))}
          hint={t('taxa.cancelHint')}
        />
      </Card>

      <div className="flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/configuracoes')}
          disabled={saving}
        >
          {t('common.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {t('taxa.saveBtn')}
        </Button>
      </div>
    </div>
  );
}
