import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, Mail } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';

import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&q=80&w=800';

export default function EsqueciSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const requestPasswordRecovery = useAuth((s) => s.requestPasswordRecovery);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email.trim() || !email.includes('@')) {
      setError(t('pwd.invalidEmail'));
      return;
    }

    setLoading(true);
    try {
      await requestPasswordRecovery(email.trim());
      setSuccess(t('pwd.recoverySent'));
      setTimeout(() => navigate('/login'), 2500);
    } catch (err: any) {
      setError(
        t('pwd.sendLinkError') + (err?.message ?? '').replace('Exception: ', '')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col">
        {/* Header with Back Button */}
        <div className="p-6">
          <button
            onClick={() => navigate('/login')}
            className="rounded-full p-2 transition hover:bg-black/5"
            aria-label={t('common.voltar')}
          >
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
        </div>

        {/* Hero image (380px, rounded 30) */}
        <div className="px-6">
          <div
            className="h-[380px] overflow-hidden rounded-[30px] bg-cover bg-center"
            style={{ backgroundImage: `url('${HERO_IMAGE}')` }}
          />
        </div>

        {/* Title + subtitle (centered) */}
        <div className="mt-12 px-10 text-center">
          <h1
            className="font-display text-[32px] font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('pwd.forgotTitle')}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B6B6B]">
            {t('pwd.forgotSub')}
          </p>
        </div>

        {/* Form */}
        <div className="mt-10 px-8">
          <form onSubmit={submit}>
            <p
              className="mb-2 text-xs font-bold"
              style={{ color: COLOR_ACCENT, letterSpacing: '2px', fontFamily: 'Inter' }}
            >
              {t('pwd.emailLabel')}
            </p>
            <div
              className="flex items-center gap-3 rounded-[20px] bg-white px-6 py-[14px]"
              style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.05)' }}
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('pwd.emailPlaceholder')}
                className="w-full bg-transparent text-[15px] text-black placeholder:text-[#B0B0B0] focus:outline-none"
              />
              <Mail className="h-5 w-5 shrink-0" style={{ color: '#D0D0D0' }} />
            </div>

            {error && (
              <p className="mt-3 text-sm font-semibold text-status-error">{error}</p>
            )}
            {success && (
              <p
                className="mt-3 rounded-lg px-4 py-3 text-sm font-semibold text-white"
                style={{ backgroundColor: COLOR_PRIMARY }}
              >
                {success}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-10 flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold uppercase text-white disabled:opacity-70"
              style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
            >
              {loading ? (
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                t('pwd.sendLink')
              )}
            </button>
          </form>
        </div>

        {/* Footer link */}
        <div className="mt-12 mb-8 flex justify-center">
          <button
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#6B6B6B] hover:text-[#404040]"
          >
            <LogIn className="h-[18px] w-[18px]" />
            {t('pwd.backToLogin')}
          </button>
        </div>
      </div>
    </div>
  );
}
