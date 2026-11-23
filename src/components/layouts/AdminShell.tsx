import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  DollarSign,
  Hourglass,
  LayoutDashboard,
  Package,
  Settings,
  Sparkles,
  UserCog,
  Users,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { ClinicSwitcher } from '@/components/common/ClinicSwitcher';
import { NotificationCenter } from '@/components/common/NotificationCenter';
import { TrialBanner } from '@/components/common/TrialBanner';
import { useT } from '@/i18n';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavItem } from './nav/types';

const PAINEL: NavItem = { to: '/admin', label: 'nav.painel', icon: LayoutDashboard, end: true };
const AGENDA: NavItem = { to: '/admin/agendamentos', label: 'nav.agenda', icon: CalendarDays };
const CLIENTES: NavItem = { to: '/admin/clientes', label: 'nav.clientes', icon: Users };
const CAIXA: NavItem = { to: '/admin/caixa', label: 'nav.caixa', icon: DollarSign };
const CONFIG: NavItem = { to: '/admin/configuracoes', label: 'nav.configuracoes', icon: Settings };

/** O que não cabe na barra de baixo vai para o "Mais". */
const MAIS: NavItem[] = [
  { to: '/admin/servicos', label: 'nav.servicos', icon: Sparkles },
  { to: '/admin/profissionais', label: 'nav.profissionais', icon: UserCog },
  { to: '/admin/lembretes', label: 'nav.lembretes', icon: WhatsAppIcon },
  { to: '/admin/lista-espera', label: 'nav.lista_espera', icon: Hourglass },
  { to: '/admin/produtos', label: 'nav.produtos', icon: Package },
  { to: '/admin/reports-admin', label: 'nav.relatorios', icon: BarChart3 },
  { to: '/admin/assinatura', label: 'nav.assinatura', icon: CreditCard },
  CONFIG,
];

const MENU: NavItem[] = [
  PAINEL,
  AGENDA,
  { to: '/admin/lembretes', label: 'nav.lembretes', icon: WhatsAppIcon },
  { to: '/admin/lista-espera', label: 'nav.lista_espera', icon: Hourglass },
  { to: '/admin/servicos', label: 'nav.servicos', icon: Sparkles },
  CLIENTES,
  { to: '/admin/profissionais', label: 'nav.profissionais', icon: UserCog },
  { to: '/admin/produtos', label: 'nav.produtos', icon: Package },
  CAIXA,
  { to: '/admin/reports-admin', label: 'nav.relatorios', icon: BarChart3 },
  { to: '/admin/assinatura', label: 'nav.assinatura', icon: CreditCard },
  CONFIG,
];

export function AdminShell() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { nomeComercial, logoUrl, loadConfig } = useAppConfig();

  // Sincroniza configurações da clínica ativa sempre que ela muda.
  useEffect(() => {
    loadConfig(clinicaAtivaId);
  }, [clinicaAtivaId, loadConfig]);

  const sair = () => navigate('/admin/confirmacao-logout');

  return (
    <AppShell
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
      faixa={clinicaAtivaId ? <TrialBanner clinicaId={clinicaAtivaId} /> : undefined}
      semBarraEm={[/^\/admin\/confirmacao-logout/]}
    />
  );
}
