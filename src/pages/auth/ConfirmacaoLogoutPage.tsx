import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';

export default function ConfirmacaoLogoutPage() {
  const navigate = useNavigate();
  const t = useT();
  const logout = useAuth((s) => s.logout);
  const [loading, setLoading] = useState(false);

  const handleLogout = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    try {
      await logout();
    } catch (err) {
      console.error('Erro ao sair da conta:', err);
    } finally {
      // Sempre navega para /login — o estado de auth foi limpo no logout()
      navigate('/login', { replace: true });
    }
  };

  const dismiss = () => {
    if (loading) return;
    navigate(-1);
  };

  return (
    <div
      className="modal-overlay"
      onClick={dismiss}
    >
      <div
        className="modal-panel max-w-md overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
                <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
          <LogOut className="h-9 w-9 text-primary" />
        </div>
        <h2 className="mt-8 text-center font-display text-[28px] font-bold text-ink">
          {t('clogout.title')}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-center text-base leading-relaxed text-ink-muted">
          {t('clogout.desc')}
        </p>
        <div className="mt-10 space-y-3">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl bg-status-error h-12 text-base font-semibold text-white shadow-card disabled:opacity-70"
          >
            {loading ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('clogout.confirm')
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
            disabled={loading}
            className="inline-flex items-center justify-center w-full rounded-xl border border-primary/10 bg-white h-12 text-base font-semibold text-primary disabled:opacity-50"
          >
            {t('clogout.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
