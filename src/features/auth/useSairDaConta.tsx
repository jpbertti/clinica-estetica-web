import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { useT } from '@/i18n';

export type AreaSair = 'cliente' | 'equipe';

/**
 * Sair da conta com a confirmação padrão (diálogo de perigo por cima da tela atual).
 * Devolve `true` se saiu e `false` se a pessoa escolheu ficar.
 */
export function useSairDaConta(area: AreaSair) {
  const navigate = useNavigate();
  const t = useT();
  const logout = useAuth((s) => s.logout);

  return useCallback(async (): Promise<boolean> => {
    const ok = await confirmar({
      variant: 'danger',
      icon: <LogOut className="h-6 w-6" />,
      title: t('sair.title'),
      message: area === 'cliente' ? t('sair.descCliente') : t('sair.descEquipe'),
      confirmLabel: t('sair.confirm'),
      cancelLabel: t('sair.stay'),
    });
    if (!ok) return false;
    try {
      await logout();
    } catch (err) {
      console.error('Erro ao sair da conta:', err);
    } finally {
      // O estado de auth já foi limpo no logout(); sempre volta para o login.
      navigate('/login', { replace: true });
    }
    return true;
  }, [area, logout, navigate, t]);
}
