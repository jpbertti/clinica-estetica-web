import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, Tag } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { useT } from '@/i18n';
import { useEvento } from '@/hooks/useEvento';

// Ícones ilustrados escolhidos pelo usuário (DESIGN.md › Ícones ilustrados). Promoções e
// Meu plano seguem de traço até ele dizer. Dados da clínica mostra a logo; sem logo, `clinicas`.
const Clinica = iconeSistema('clinicas');
const Taxas = iconeSistema('financeiro');
const Detalhes = iconeSistema('informacoes');
const Horarios = iconeSistema('relogio');
const Fichas = iconeSistema('ficha-anamnese');
const Termos = iconeSistema('vazio-fichas-admin');
const Fotos = iconeSistema('antes-depois-fotos');
const Orientacoes = iconeSistema('orientacao-pos-atendimento');
const Pagamentos = iconeSistema('planos-cobrancas');
const DuasEtapas = iconeSistema('duas-etapas');
const Senha = iconeSistema('trocar-senha');
const Nfse = iconeSistema('nfe');
const Fidelidade = iconeSistema('procedimentos-2');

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
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('navegacao.configuracoes')} />

      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-8">
          <MenuList grupo={t('configuracoes.grpClinic')}>
            <MenuItem
              icone={config.logoUrl ? <img loading="lazy" decoding="async" src={config.logoUrl} alt="" /> : <Clinica />}
              titulo={t('configuracoes.dataTitle')}
              descricao={config.nomeComercial ? [config.nomeComercial, endereco].filter(Boolean).join(' · ') : t('configuracoes.dataSub')}
              onClick={() => navigate('/admin/configuracoes/dados')}
            />
            <MenuItem icone={<Detalhes />} titulo={t('configuracoes.scDetails')} descricao={t('configuracoes.scDetailsSub')} onClick={() => navigate('/admin/configuracoes/detalhes')} />
            <MenuItem icone={<Horarios />} titulo={t('configuracoes.scHours')} descricao={t('configuracoes.scHoursSub')} onClick={() => navigate('/admin/horarios')} />
          </MenuList>

          <MenuList grupo={t('configuracoes.grpMoney')}>
            <MenuItem icone={<Pagamentos />} titulo={t('configuracoes.scPayments')} descricao={t('configuracoes.scPaymentsSub')} onClick={() => navigate('/admin/configuracoes/pagamentos')} />
            <MenuItem icone={<Taxas />} titulo={t('configuracoes.scFees')} descricao={t('configuracoes.scFeesSub')} onClick={() => navigate('/admin/configuracoes/taxas')} />
            <MenuItem icone={<Nfse />} titulo={t('configuracoes.scNfse')} descricao={t('configuracoes.scNfseSub')} onClick={() => navigate('/admin/configuracoes/nfse')} />
          </MenuList>

          <MenuList grupo={t('configuracoes.grpClients')}>
            <MenuItem icone={<Tag />} titulo={t('promocoes.title')} descricao={t('configuracoes.scPromosSub')} onClick={() => navigate('/admin/promocoes')} />
            <MenuItem icone={<Fidelidade />} titulo={t('navegacao.fidelidade')} descricao={t('configuracoes.scFidelidadeSub')} onClick={() => navigate('/admin/fidelidade')} />
          </MenuList>
        </div>

        <div className="flex flex-col gap-8">
          <MenuList grupo={t('configuracoes.grpRecords')}>
            <MenuItem icone={<Fichas />} titulo={t('configuracoes.scFichas')} descricao={t('configuracoes.scFichasSub')} onClick={() => navigate('/admin/modelos-ficha')} />
            <MenuItem icone={<Termos />} titulo={t('configuracoes.scTermos')} descricao={t('configuracoes.scTermosSub')} onClick={() => navigate('/admin/modelos-termo')} />
            <MenuItem icone={<Orientacoes />} titulo={t('orientacoes.menuTitulo')} descricao={t('orientacoes.menuSubClinica')} onClick={() => navigate('/admin/modelos-orientacao')} />
            <MenuItem icone={<Fotos />} titulo={t('configuracoes.scFotos')} descricao={t('configuracoes.scFotosSub')} onClick={() => navigate('/admin/clientes')} />
          </MenuList>

          <MenuList grupo={t('configuracoes.grpAccount')}>
            <MenuItem icone={<Receipt />} titulo={t('configuracoes.scPlan')} descricao={t('configuracoes.scPlanSub')} onClick={() => navigate('/admin/assinatura')} />
            <MenuItem icone={<Senha />} titulo={t('profissional.perfil.changePassword')} descricao={t('configuracoes.scPasswordSub')} onClick={() => navigate('/alterar-senha')} />
            <MenuItem icone={<DuasEtapas />} titulo={t('senha.doisFatores.title')} descricao={t('senha.doisFatores.menuDesc')} onClick={() => navigate('/verificacao-duas-etapas')} />
          </MenuList>
        </div>
      </div>
    </div>
  );
}
