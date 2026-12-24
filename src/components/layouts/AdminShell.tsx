import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Building2, Settings } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { ClinicSwitcher } from '@/components/common/ClinicSwitcher';
import { NotificationCenter } from '@/components/common/NotificationCenter';
import { TrialBanner } from '@/components/common/TrialBanner';
import { GuiaPainel } from '@/components/admin/GuiaPainel';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT } from '@/i18n';
import { ConviteAvisos } from '@/features/avisos/ConviteAvisos';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavEntrada, NavItem } from './nav/types';

// Ícones ilustrados do menu lateral, do "Mais" e da barra de baixo (biblioteca do sistema).
const IC = {
  painel: iconeSistema('dashboard'),
  agenda: iconeSistema('calendario'),
  lembretes: iconeSistema('whatsapp'),
  listaEspera: iconeSistema('vazio-lista-espera'),
  servicos: iconeSistema('vazio-procedimentos'),
  clientes: iconeSistema('clientes2'),
  retornos: iconeSistema('retorno-cliente'),
  aniversarios: iconeSistema('aniversario'),
  orcamentos: iconeSistema('orcamentos'),
  profissionais: iconeSistema('vazio-profissionais'),
  produtos: iconeSistema('produtos'),
  insumos: iconeSistema('insumos'),
  caixa: iconeSistema('caixa-registradora'),
  links: iconeSistema('link-pagamento'),
  financeiro: iconeSistema('financeiro'),
  relatorios: iconeSistema('relatorios'),
  plano: iconeSistema('planos-cobrancas'),
  config: iconeSistema('configuracao2'),
  mais: iconeSistema('mais'),
  sair: iconeSistema('sair'),
};

const PAINEL: NavItem = { to: '/admin', label: 'navegacao.painel', icon: IC.painel, end: true };
const AGENDA: NavItem = { to: '/admin/agendamentos', label: 'navegacao.agenda', icon: IC.agenda };
const CLIENTES: NavItem = { to: '/admin/clientes', label: 'navegacao.clientes', icon: IC.clientes };
const RETORNOS: NavItem = { to: '/admin/retornos', label: 'navegacao.retornos', icon: IC.retornos };
const ANIVERSARIOS: NavItem = { to: '/admin/aniversarios', label: 'navegacao.aniversarios', icon: IC.aniversarios };
const ORCAMENTOS: NavItem = { to: '/admin/orcamentos', label: 'navegacao.orcamentos', icon: IC.orcamentos };
const LINKS: NavItem = { to: '/admin/links-pagamento', label: 'navegacao.linksPagamento', icon: IC.links };
const CAIXA: NavItem = { to: '/admin/caixa', label: 'navegacao.caixa', icon: IC.caixa };
const FINANCEIRO: NavItem = { to: '/admin/financeiro', label: 'navegacao.financeiro', icon: IC.financeiro };
const LEMBRETES: NavItem = { to: '/admin/lembretes', label: 'navegacao.lembretes', icon: IC.lembretes };
const LISTA_ESPERA: NavItem = { to: '/admin/lista-espera', label: 'navegacao.lista_espera', icon: IC.listaEspera };
const CONFIG: NavItem = { to: '/admin/configuracoes', label: 'navegacao.configuracoes', icon: IC.config };

/** Menu lateral: links soltos e grupos que abrem as sub-abas (a primeira sub-aba é a tela da aba). */
const MENU: NavEntrada[] = [
  PAINEL,
  {
    label: 'navegacao.agenda',
    icon: IC.agenda,
    filhos: [{ ...AGENDA, label: 'navegacao.calendario', icon: IC.agenda }, LEMBRETES, LISTA_ESPERA],
  },
  { to: '/admin/servicos', label: 'navegacao.servicos', icon: IC.servicos },
  {
    label: 'navegacao.clientes',
    icon: IC.clientes,
    filhos: [{ ...CLIENTES, label: 'navegacao.listaClientes', icon: IC.clientes }, RETORNOS, ANIVERSARIOS, ORCAMENTOS],
  },
  { to: '/admin/profissionais', label: 'navegacao.profissionais', icon: IC.profissionais },
  {
    label: 'navegacao.produtos',
    icon: IC.produtos,
    filhos: [
      { to: '/admin/produtos', label: 'navegacao.vendaProdutos', icon: IC.produtos },
      { to: '/admin/insumos', label: 'navegacao.insumos', icon: IC.insumos },
    ],
  },
  {
    label: 'navegacao.caixa',
    icon: IC.caixa,
    filhos: [{ ...CAIXA, label: 'navegacao.controleCaixa', icon: IC.caixa }, LINKS, FINANCEIRO],
  },
  { to: '/admin/reports-admin', label: 'navegacao.relatorios', icon: IC.relatorios },
  { to: '/admin/assinatura', label: 'navegacao.assinatura', icon: IC.plano },
  CONFIG,
];

/** "Mais" do celular: o mesmo menu, sem o Painel (que já está na barra); os grupos abrem as sub-abas. */
const MAIS: NavEntrada[] = MENU.filter((e) => e !== PAINEL);

export function AdminShell() {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  // Guia do painel: abre com ?guia=1 (tela de boas-vindas ou "Ver o guia" nos primeiros passos).
  const guiaAberto = params.get('guia') === '1' && !!userId;
  const fecharGuia = () => {
    const p = new URLSearchParams(params);
    p.delete('guia');
    setParams(p, { replace: true });
  };
  const { nomeComercial, logoUrl, loadConfig } = useAppConfig();

  // Sincroniza configurações da clínica ativa sempre que ela muda.
  useEffect(() => {
    loadConfig(clinicaAtivaId);
  }, [clinicaAtivaId, loadConfig]);

  const sairDaConta = useSairDaConta('equipe');
  const sair = () => { void sairDaConta(); };

  return (
    <>
    <AppShell
      convite={<ConviteAvisos />}
      menu={MENU}
      abas={[PAINEL, AGENDA, CLIENTES, CAIXA]}
      mais={MAIS}
      iconeMais={IC.mais}
      iconeSair={IC.sair}
      marca={{
        logo: logoUrl ? (
          <img loading="eager" src={logoUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <Building2 className="h-5 w-5 text-primary" />
        ),
        titulo: nomeComercial,
        subtitulo: t('admin.shell.panel'),
      }}
      titulo={nomeComercial}
      acoes={
        <>
          <NotificationCenter atividades />
          <ClinicSwitcher compact />
        </>
      }
      conta={<AccountMenu items={[{ ...CONFIG, icon: Settings }]} onSair={sair} />}
      onSair={sair}
      // Na boas-vindas e na assinatura a faixa do teste não aparece: as próprias telas já falam do teste e da cobrança.
      faixa={clinicaAtivaId && !/^\/admin\/(boas-vindas|assinatura)/.test(pathname) ? <TrialBanner clinicaId={clinicaAtivaId} /> : undefined}
      semBarraEm={[/^\/admin\/confirmacao-logout/, /^\/admin\/boas-vindas/]}
    />
    {guiaAberto && <GuiaPainel userId={userId as string} onFim={fecharGuia} />}
    </>
  );
}
