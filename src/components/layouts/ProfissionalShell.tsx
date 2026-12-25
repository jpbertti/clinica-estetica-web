import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, CalendarDays, Home, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { Avatar } from '@/components/common/Avatar';
import { ClinicSwitcher } from '@/components/common/ClinicSwitcher';
import { ClinicaSuspensaFaixa } from '@/components/common/ClinicaSuspensaFaixa';
import { NotificationCenter } from '@/components/common/NotificationCenter';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT } from '@/i18n';
import { ConviteAvisos } from '@/features/avisos/ConviteAvisos';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavItem } from './nav/types';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

const PERFIL: NavItem = { to: '/profissional/perfil', label: 'navegacao.perfil', icon: User };
const ITENS: NavItem[] = [
  { to: '/profissional/inicio', label: 'navegacao.inicio', icon: Home },
  { to: '/profissional/agenda', label: 'navegacao.agenda', icon: CalendarDays },
  { to: '/profissional/relatorios', label: 'navegacao.relatorios', icon: BarChart3 },
  PERFIL,
];

export function ProfissionalShell() {
  const { userNome, userAvatarUrl } = useAuth();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { nomeComercial, loadConfig } = useAppConfig();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useT();

  // Sincroniza configurações da clínica ativa sempre que ela muda.
  useEffect(() => {
    loadConfig(clinicaAtivaId);
  }, [clinicaAtivaId, loadConfig]);

  const sairDaConta = useSairDaConta('equipe');
  const sair = () => { void sairDaConta(); };

  return (
    <AppShell
      convite={<ConviteAvisos />}
      menu={ITENS}
      abas={ITENS}
      marca={{
        logo: <Avatar src={userAvatarUrl} name={userNome} size={40} />,
        titulo: userNome ?? '',
        subtitulo: t('profissional.role'),
      }}
      titulo={nomeComercial}
      acoes={
        <>
          <NotificationCenter />
          <ClinicSwitcher compact />
        </>
      }
      conta={<AccountMenu items={[PERFIL]} onSair={sair} />}
      onSair={sair}
      faixa={clinicaAtivaId ? <ClinicaSuspensaFaixa clinicaId={clinicaAtivaId} /> : undefined}
      larguraMaxima
      semBarraEm={[/^\/profissional\/(novo-agendamento|confirmacao-logout)/]}
      flutuante={
        // Novo agendamento: só na agenda, logo acima da barra de baixo.
        pathname.startsWith('/profissional/agenda') ? (
          <button type="button"
            onClick={() => navigate('/profissional/novo-agendamento')}
            className="press fixed bottom-[calc(var(--bottom-nav-h,0px)+var(--aviso-cookies-h,0px)+1.5rem)] right-6 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-elev hover:opacity-90"
            title={t('profissional.novoAgendamento')}
            aria-label={t('profissional.novoAgendamento')}
          >
            <Adicionar />
          </button>
        ) : undefined
      }
    />
  );
}
