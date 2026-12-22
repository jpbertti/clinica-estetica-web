import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  Calendar,
  Contact,
  Wallet,
  Cake,
  CalendarDays,
  CreditCard,
  DollarSign,
  Hourglass,
  Link2,
  TicketPercent,
  LayoutDashboard,
  Package,
  Settings,
  Sparkles,
  UserCog,
  Users,
  Receipt,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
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

const PAINEL: NavItem = { to: '/admin', label: 'navegacao.painel', icon: LayoutDashboard, end: true };
const AGENDA: NavItem = { to: '/admin/agendamentos', label: 'navegacao.agenda', icon: CalendarDays };
const CLIENTES: NavItem = { to: '/admin/clientes', label: 'navegacao.clientes', icon: Users };
const RETORNOS: NavItem = { to: '/admin/retornos', label: 'navegacao.retornos', icon: RotateCcw };
const ANIVERSARIOS: NavItem = { to: '/admin/aniversarios', label: 'navegacao.aniversarios', icon: Cake };
const ORCAMENTOS: NavItem = { to: '/admin/orcamentos', label: 'navegacao.orcamentos', icon: ReceiptText };
const LINKS: NavItem = { to: '/admin/links-pagamento', label: 'navegacao.linksPagamento', icon: Link2 };
const CUPONS: NavItem = { to: '/admin/cupons', label: 'navegacao.cupons', icon: TicketPercent };
const CAIXA: NavItem = { to: '/admin/caixa', label: 'navegacao.caixa', icon: DollarSign };
const FINANCEIRO: NavItem = { to: '/admin/financeiro', label: 'navegacao.financeiro', icon: Receipt };
const LEMBRETES: NavItem = { to: '/admin/lembretes', label: 'navegacao.lembretes', icon: WhatsAppIcon };
const LISTA_ESPERA: NavItem = { to: '/admin/lista-espera', label: 'navegacao.lista_espera', icon: Hourglass };
const CONFIG: NavItem = { to: '/admin/configuracoes', label: 'navegacao.configuracoes', icon: Settings };

/** Menu lateral: links soltos e grupos que abrem as sub-abas (a primeira sub-aba é a tela da aba). */
const MENU: NavEntrada[] = [
  PAINEL,
  {
    label: 'navegacao.agenda',
    icon: CalendarDays,
    filhos: [{ ...AGENDA, label: 'navegacao.calendario', icon: Calendar }, LEMBRETES, LISTA_ESPERA],
  },
  { to: '/admin/servicos', label: 'navegacao.servicos', icon: Sparkles },
  {
    label: 'navegacao.clientes',
    icon: Users,
    filhos: [{ ...CLIENTES, label: 'navegacao.listaClientes', icon: Contact }, RETORNOS, ANIVERSARIOS, ORCAMENTOS],
  },
  { to: '/admin/profissionais', label: 'navegacao.profissionais', icon: UserCog },
  { to: '/admin/produtos', label: 'navegacao.produtos', icon: Package },
  {
    label: 'navegacao.caixa',
    icon: DollarSign,
    filhos: [{ ...CAIXA, label: 'navegacao.controleCaixa', icon: Wallet }, LINKS, CUPONS, FINANCEIRO],
  },
  { to: '/admin/reports-admin', label: 'navegacao.relatorios', icon: BarChart3 },
  { to: '/admin/assinatura', label: 'navegacao.assinatura', icon: CreditCard },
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
      conta={<AccountMenu items={[CONFIG]} onSair={sair} />}
      onSair={sair}
      // Na boas-vindas e na assinatura a faixa do teste não aparece: as próprias telas já falam do teste e da cobrança.
      faixa={clinicaAtivaId && !/^\/admin\/(boas-vindas|assinatura)/.test(pathname) ? <TrialBanner clinicaId={clinicaAtivaId} /> : undefined}
      semBarraEm={[/^\/admin\/confirmacao-logout/, /^\/admin\/boas-vindas/]}
    />
    {guiaAberto && <GuiaPainel userId={userId as string} onFim={fecharGuia} />}
    </>
  );
}
