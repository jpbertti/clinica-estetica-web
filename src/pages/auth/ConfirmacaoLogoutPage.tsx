import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';

export default function ConfirmacaoLogoutPage() {
  const navigate = useNavigate();
  const t = useT();
  const logout = useAuth((s) => s.logout);
  const [loading, setLoading] = useState(false);

  const sair = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await logout();
    } catch (err) {
      console.error('Erro ao sair da conta:', err);
    } finally {
      // Sempre navega para /login: o estado de auth foi limpo no logout()
      navigate('/login', { replace: true });
    }
  };

  const ficar = () => {
    if (loading) return;
    navigate(-1);
  };

  return (
    <Modal
      open
      onClose={ficar}
      size="sm"
      icon={<LogOut className="h-5 w-5" />}
      title={t('clogout.title')}
      subtitle={t('clogout.desc')}
      footer={
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="cancel" onClick={ficar} disabled={loading}>
            {t('clogout.cancel')}
          </Button>
          <Button variant="danger" onClick={sair} loading={loading}>
            {t('clogout.confirm')}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-ink-muted">{t('clogout.body')}</p>
    </Modal>
  );
}
