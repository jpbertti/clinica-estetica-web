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
  const navState: EstadoSucesso = (useLocation().state as EstadoSucesso | null) ?? {};
  const paid = Boolean(navState.paid);
  const sinal = Boolean(navState.sinal);

  const goHome = () => {
    if (isAdmin) navigate('/admin/agendamentos', { replace: true });
    else navigate('/agenda', { replace: true });
  };

  return (
    <ResultScreen
      onClose={goHome}
      title={paid ? t('succ.appt.paidTitle') : sinal ? t('succ.appt.depositTitle') : t('succ.appt.bookedTitle')}
      badge={
        (paid || sinal) && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            <BadgeCheck className="h-4 w-4" />
            {paid ? t('succ.appt.paidBadge') : t('succ.appt.depositBadge')}
          </span>
        )
      }
      description={paid ? t('succ.appt.paidDesc') : sinal ? t('succ.appt.depositDesc') : t('succ.appt.bookedDesc')}
      primary={
        <Button size="lg" className="w-full" onClick={goHome}>
          {isAdmin ? t('succ.appt.backToAgenda') : t('succ.backHome')}
        </Button>
      }
    />
  );
}
