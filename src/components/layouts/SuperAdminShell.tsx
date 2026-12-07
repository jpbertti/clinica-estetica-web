import { Building2, LayoutDashboard, Receipt, Shield, Ticket, Users } from 'lucide-react';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT } from '@/i18n';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavItem } from './nav/types';

const ITENS: NavItem[] = [
  { to: '/super/dashboard', label: 'nav.painel', icon: LayoutDashboard, end: true },
  { to: '/super/clinicas', label: 'sas.clinics', icon: Building2 },
  { to: '/super/mensalidades', label: 'sas.subscriptions', icon: Receipt, end: true },
  { to: '/super/clientes', label: 'sas.clients', icon: Users, end: true },
  { to: '/super/cupons', label: 'sas.coupons', icon: Ticket, end: true },
];

/** Na barra de baixo do celular, "Mensalidades" não cabe: lá vira "Faturas". */
const ABAS: NavItem[] = ITENS.map((i) => (i.to === '/super/mensalidades' ? { ...i, label: 'sas.subscriptionsShort' } : i));

export function SuperAdminShell() {
  const t = useT();
  const sairDaConta = useSairDaConta('equipe');
  const sair = () => { void sairDaConta(); };

  return (
    <AppShell
      menu={ITENS}
      abas={ABAS}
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
