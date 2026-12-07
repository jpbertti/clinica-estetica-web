import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Clock,
  CreditCard,
  DollarSign,
  FileCheck2,
  FileSignature,
  FileText,
  Gift,
  Images,
  Info,
  KeyRound,
  Receipt,
  Tag,
} from 'lucide-react';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { useT } from '@/i18n';
import { useEvento } from '@/hooks/useEvento';

/**
 * Configurações do admin: só atalhos, em grupos. O formulário de logo, endereço e
 * contato fica em Dados da clínica (/admin/configuracoes/dados).
 * No computador os grupos ficam em duas colunas.
 */
export default function AdminConfiguracoesPage() {
  const navigate = useNavigate();
  const t = useT();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const carregarConfig = useEvento(() => {
    if (!config.loaded) config.loadConfig(clinicaAtivaId);
  });
  useEffect(() => carregarConfig(), [carregarConfig]);

  const endereco = [config.cidade, config.uf].filter(Boolean).join(' - ');

  return (
    <div>
      <PageHeader title={t('nav.configuracoes')} />

      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-8">
          <MenuList grupo={t('cfg.grpClinic')}>
            <MenuItem
              icone={config.logoUrl ? <img loading="lazy" decoding="async" src={config.logoUrl} alt="" /> : <Building2 />}
              titulo={t('cfg.dataTitle')}
              descricao={config.nomeComercial ? [config.nomeComercial, endereco].filter(Boolean).join(' · ') : t('cfg.dataSub')}
              onClick={() => navigate('/admin/configuracoes/dados')}
            />
            <MenuItem icone={<Info />} titulo={t('cfg.scDetails')} descricao={t('cfg.scDetailsSub')} onClick={() => navigate('/admin/configuracoes/detalhes')} />
            <MenuItem icone={<Clock />} titulo={t('cfg.scHours')} descricao={t('cfg.scHoursSub')} onClick={() => navigate('/admin/horarios')} />
          </MenuList>

          <MenuList grupo={t('cfg.grpMoney')}>
            <MenuItem icone={<CreditCard />} titulo={t('cfg.scPayments')} descricao={t('cfg.scPaymentsSub')} onClick={() => navigate('/admin/configuracoes/pagamentos')} />
            <MenuItem icone={<DollarSign />} titulo={t('cfg.scFees')} descricao={t('cfg.scFeesSub')} onClick={() => navigate('/admin/configuracoes/taxas')} />
            <MenuItem icone={<FileCheck2 />} titulo={t('cfg.scNfse')} descricao={t('cfg.scNfseSub')} onClick={() => navigate('/admin/configuracoes/nfse')} />
          </MenuList>

          <MenuList grupo={t('cfg.grpClients')}>
            <MenuItem icone={<Tag />} titulo={t('promo.title')} descricao={t('cfg.scPromosSub')} onClick={() => navigate('/admin/promocoes')} />
            <MenuItem icone={<Gift />} titulo={t('nav.fidelidade')} descricao={t('cfg.scFidelidadeSub')} onClick={() => navigate('/admin/fidelidade')} />
          </MenuList>
        </div>

        <div className="flex flex-col gap-8">
          <MenuList grupo={t('cfg.grpRecords')}>
            <MenuItem icone={<FileText />} titulo={t('cfg.scFichas')} descricao={t('cfg.scFichasSub')} onClick={() => navigate('/admin/modelos-ficha')} />
            <MenuItem icone={<FileSignature />} titulo={t('cfg.scTermos')} descricao={t('cfg.scTermosSub')} onClick={() => navigate('/admin/modelos-termo')} />
            <MenuItem icone={<Images />} titulo={t('cfg.scFotos')} descricao={t('cfg.scFotosSub')} onClick={() => navigate('/admin/clientes')} />
          </MenuList>

          <MenuList grupo={t('cfg.grpAccount')}>
            <MenuItem icone={<Receipt />} titulo={t('cfg.scPlan')} descricao={t('cfg.scPlanSub')} onClick={() => navigate('/admin/assinatura')} />
            <MenuItem icone={<KeyRound />} titulo={t('prof.perfil.changePassword')} descricao={t('cfg.scPasswordSub')} onClick={() => navigate('/alterar-senha')} />
          </MenuList>
        </div>
      </div>
    </div>
  );
}
