import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';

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
      className="fixed inset-0 z-40 flex flex-col justify-end bg-black/40 sm:items-center sm:justify-center sm:p-4"
      onClick={dismiss}
    >
      <div
        className="w-full max-w-md rounded-t-[32px] bg-white px-6 pt-3 pb-6 shadow-elev sm:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-10 h-1 w-10 rounded-full bg-divider sm:hidden" />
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
            className="flex w-full items-center justify-center rounded-[15px] bg-status-error py-4 text-base font-bold tracking-wide text-white shadow-card disabled:opacity-70"
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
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
            className="w-full rounded-[15px] border border-primary/10 bg-white py-4 text-base font-bold tracking-wide text-primary disabled:opacity-50"
          >
            {t('clogout.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
