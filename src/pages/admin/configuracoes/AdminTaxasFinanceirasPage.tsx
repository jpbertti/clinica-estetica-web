import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { LinhaValor } from '@/components/common/LinhaValor';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { faltasRepo } from '@/repositories/faltas';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { PoliticaFaltasSecao } from '@/features/faltas/PoliticaFaltasSecao';
import { validarPolitica, type PoliticaFaltas } from '@/features/faltas/faltas';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const CalendarioCancelado = iconeSistema('calendario-cancelado');

const Cartao = iconeSistema('cartao');
const Desconto = iconeSistema('desconto');

export default function AdminTaxasFinanceirasPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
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
  const qc = useQueryClient();
  // Política de faltas (13.2): rascunho só depois de mexer; até lá vale a salva.
  const [politicaEditada, setPoliticaEditada] = useState<PoliticaFaltas | null>(null);
  const { data: politicaSalva, isLoading: carregandoPolitica } = useQuery({
    queryKey: ['politicaFaltas', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => faltasRepo.politica(clinicaAtivaId as string),
  });
  const { data: cfgPagamento } = useQuery({
    queryKey: ['pagamentosConfig', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => pagamentosRepo.getConfig(clinicaAtivaId as string),
  });
  const politica = politicaEditada ?? politicaSalva;
  const pagamentoOnline = !!cfgPagamento && cfgPagamento.ativo && cfgPagamento.provedor === 'asaas';

  const carregarConfig = useEvento(() => {
    if (config.loaded) return;
    void config.loadConfig(clinicaAtivaId).then(() => {
      // Formulário em branco, salvo, apagaria os dados da clínica.
      const { falha } = useAppConfig.getState();
      if (falha) falhou(falha);
      else setLoading(false);
    });
  });
  useEffect(() => carregarConfig(), [carregarConfig]);

  const preencherDaConfig = useEvento(() => {
    if (!config.loaded) return;
    setTaxaDebito(config.taxaDebito);
    setTaxaCredito(config.taxaCredito);
    setTaxaCreditoParcelado(config.taxaCreditoParcelado);
    setTaxaPix(config.taxaPix);
    setDescontoMaximo(config.descontoMaximoPercentual);
    setPrazoCancelamento(config.prazoCancelamentoHoras);
    setLoading(false);
  });
  useEffect(() => preencherDaConfig(), [config.loaded, preencherDaConfig]);

  const handleSave = async () => {
    if (descontoMaximo < 0 || descontoMaximo > 100) {
      toast.error(t('taxa.discountRange'));
      return;
    }
    if (!Number.isInteger(prazoCancelamento) || prazoCancelamento < 0 || prazoCancelamento > 720) {
      toast.error(t('taxa.cancelRange'));
      return;
    }
    const erroPolitica = politicaEditada ? validarPolitica(politicaEditada) : null;
    if (erroPolitica) {
      toast.error(t(erroPolitica));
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
      await configuracoesRepo.atualizar(config.id, payload);
      if (politicaEditada && clinicaAtivaId) {
        await faltasRepo.salvarPolitica(clinicaAtivaId, politicaEditada);
        await qc.invalidateQueries({ queryKey: ['politicaFaltas', clinicaAtivaId] });
        setPoliticaEditada(null);
      }
      await config.loadConfig(clinicaAtivaId);
      toast.success(t('taxa.saved'));
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading || carregandoPolitica) return <Loading variant="formulario" linhas={4} />;

  const lista = 'divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card';

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/configuracoes')} title={t('taxa.title')} subtitle={t('taxa.subtitle')} />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={t('taxa.eyebrowFees')} titulo={t('taxa.cardsPix')} apoio={t('taxa.feesHint')}>
          <ul className={lista}>
            <li>
              <LinhaValor icone={<Cartao />} titulo={t('taxa.debit')} sufixo="%" max={100} step={0.01} value={taxaDebito} onChange={setTaxaDebito} />
            </li>
            <li>
              <LinhaValor icone={<Cartao />} titulo={t('taxa.creditCash')} sufixo="%" max={100} step={0.01} value={taxaCredito} onChange={setTaxaCredito} />
            </li>
            <li>
              <LinhaValor
                icone={<Cartao />}
                titulo={t('taxa.creditInstallment')}
                apoio={t('taxa.whenInstallment')}
                sufixo="%" max={100} step={0.01}
                value={taxaCreditoParcelado}
                onChange={setTaxaCreditoParcelado}
              />
            </li>
            <li>
              <LinhaValor icone={<PixIcon />} titulo="Pix" sufixo="%" max={100} step={0.01} value={taxaPix} onChange={setTaxaPix} />
            </li>
          </ul>
        </SecaoForm>

        <SecaoForm eyebrow={t('taxa.eyebrowDiscount')} titulo={t('taxa.discountSection')}>
          <div className={lista}>
            <LinhaValor
              icone={<Desconto />}
              titulo={t('taxa.maxDiscount')}
              apoio={t('taxa.maxDiscountHint')}
              sufixo="%" max={100} step={0.01}
              value={descontoMaximo}
              onChange={setDescontoMaximo}
            />
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('taxa.eyebrowCancel')} titulo={t('taxa.cancelSection')}>
          <div className={lista}>
            <LinhaValor
              icone={<CalendarioCancelado />}
              titulo={t('taxa.cancelHoursShort')}
              apoio={t('taxa.cancelHint')}
              sufixo="h"
              min={0}
              max={720}
              step={1}
              value={prazoCancelamento}
              onChange={(v) => setPrazoCancelamento(Math.trunc(v))}
            />
          </div>
        </SecaoForm>

        {politica && (
          <PoliticaFaltasSecao
            valor={politica}
            onChange={setPoliticaEditada}
            prazoHoras={prazoCancelamento}
            pagamentoOnline={pagamentoOnline}
          />
        )}
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
