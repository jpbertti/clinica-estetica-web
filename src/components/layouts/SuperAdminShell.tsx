import { useNavigate } from 'react-router-dom';
import { Building2, LayoutDashboard, Shield, Ticket, Users } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavItem } from './nav/types';

const ITENS: NavItem[] = [
  { to: '/super/dashboard', label: 'nav.painel', icon: LayoutDashboard, end: true },
  { to: '/super/clinicas', label: 'sas.clinics', icon: Building2 },
  { to: '/super/clientes', label: 'sas.clients', icon: Users, end: true },
  { to: '/super/cupons', label: 'sas.coupons', icon: Ticket, end: true },
];

export function SuperAdminShell() {
  const navigate = useNavigate();
  const t = useT();
  const logout = useAuth((s) => s.logout);
  const sair = () => logout().then(() => navigate('/login', { replace: true }));

  return (
    <AppShell
      menu={ITENS}
      abas={ITENS}
      marca={{
        logo: <Shield className="h-5 w-5 text-primary" />,
        titulo: t('sas.platform'),
        subtitulo: t('sas.superadmin'),
      }}
      titulo={t('sas.platform')}
      conta={<AccountMenu items={[]} onSair={sair} />}
      onSair={sair}
    />
  );
}
