import { useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { ResultScreen } from '@/components/common/ResultScreen';
import type { EstadoSucesso } from '@/types/navegacao';

export default function SucessoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const isAdmin = useAuth((s) => s.isAdmin)();
  const isProf = useAuth((s) => s.isProfissional)();
  const navState: EstadoSucesso = (useLocation().state as EstadoSucesso | null) ?? {};
  const paid = Boolean(navState.paid);
  const sinal = Boolean(navState.sinal);

  const goHome = () => {
    if (isAdmin) navigate('/admin/agendamentos', { replace: true });
    else if (isProf) navigate('/profissional/agenda', { replace: true });
    else navigate('/agenda', { replace: true });
  };

  return (
    <ResultScreen
      onClose={goHome}
      title={paid ? t('sucesso.appt.paidTitle') : sinal ? t('sucesso.appt.depositTitle') : t('sucesso.appt.bookedTitle')}
      badge={
        (paid || sinal) && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            <BadgeCheck className="h-4 w-4" />
            {paid ? t('sucesso.appt.paidBadge') : t('sucesso.appt.depositBadge')}
          </span>
        )
      }
      description={paid ? t('sucesso.appt.paidDesc') : sinal ? t('sucesso.appt.depositDesc') : t('sucesso.appt.bookedDesc')}
      primary={
        <Button size="lg" className="w-full" onClick={goHome}>
          {isAdmin || isProf ? t('sucesso.appt.backToAgenda') : t('sucesso.backHome')}
        </Button>
      }
    />
  );
}
