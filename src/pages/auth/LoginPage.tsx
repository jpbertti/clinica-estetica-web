import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { BottomNav } from '@/components/layouts/BottomNav';
import { PublicTopBar } from '@/components/common/PublicTopBar';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';
import { Spinner } from '@/components/ui/Spinner';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  // Quando o login foi acionado a partir de outra tela (ex.: agendamento),
  // voltamos pra lá após autenticar, preservando o estado de navegação.
  const from = (location.state as any)?.from as string | undefined;
  const fromState = (location.state as any)?.fromState;
  const login = useAuth((s) => s.login);
  const isAdmin = useAuth((s) => s.isAdmin);
  const isProfissional = useAuth((s) => s.isProfissional);
  const isSuperAdmin = useAuth((s) => s.isSuperAdmin);
  const t = useT();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email.trim(), password);
      // Decide a home pelo papel + vínculos. Se `perfis.tipo` ainda for 'cliente'
      // mas o usuário tem vínculo em `profissional_clinicas`, tratamos como
      // admin/profissional pra evitar travar fora da área correta.
      const st = useAuth.getState();
      const acessos = st.clinicasAcessiveis;
      const hasAdminLink = acessos.some((a) => a.papel === 'admin');
      const hasProfLink = acessos.length > 0;
      if (isSuperAdmin()) {
        navigate('/super/clinicas', { replace: true });
      } else if (isAdmin() || hasAdminLink) {
        const target =
          acessos.length > 1 && !st.clinicaAtivaId ? '/escolher-clinica' : '/admin';
        navigate(target, { replace: true });
      } else if (isProfissional() || hasProfLink) {
        const target =
          acessos.length > 1 && !st.clinicaAtivaId
            ? '/escolher-clinica'
            : '/profissional/agenda';
        navigate(target, { replace: true });
      } else {
        // Cliente: se veio de uma tela específica, retorna pra ela; senão, a
        // lista de clínicas (a raiz `/` agora é a landing pública).
        navigate(from ?? '/clinicas', { replace: true, state: fromState });
      }
    } catch (err: any) {
      const raw = (err?.message ?? '').toLowerCase();
      const friendly =
        raw.includes('invalid login credentials') ||
        raw.includes('invalid credentials') ||
        raw.includes('senha')
          ? t('auth.error.invalidCredentials')
          : err?.message ?? t('auth.error.generic');
      setError(friendly);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col pb-20" style={{ backgroundColor: COLOR_BG }}>
      {/* Cabeçalho na largura da home (landing) */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-6">
        <PublicTopBar />
      </div>

      {/* Conteúdo centralizado verticalmente no espaço restante */}
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center">
        {/* Form */}
        <div className="py-6 px-4 md:px-6 lg:px-8">
          <h1
            className="font-display text-3xl font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('auth.login.title')}
          </h1>
          <p className="mt-2 text-sm text-[#6B6B6B]">
            {t('auth.login.subtitle')}
          </p>

          <form onSubmit={submit} className="mt-8">
            {/* EMAIL */}
            <p
              className="label"
            >
              {t('auth.email')}
            </p>
            <div className="input-shell">
              <Mail className="h-5 w-5 shrink-0" style={{ color: COLOR_PRIMARY }} />
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.login.emailPlaceholder')}
              />
            </div>

            {/* SENHA */}
            <p
              className="label mt-4"
            >
              {t('auth.password')}
            </p>
            <div className="input-shell">
              <Lock className="h-5 w-5 shrink-0" style={{ color: COLOR_PRIMARY }} />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                className="shrink-0"
              >
                {showPassword ? (
                  <Eye className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                ) : (
                  <EyeOff className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                )}
              </button>
            </div>

            {error && <p className="mt-3 text-sm font-semibold text-status-error">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl h-12 text-base font-semibold text-white disabled:opacity-70"
              style={{ backgroundColor: COLOR_PRIMARY}}
            >
              {loading ? (
                <Spinner size="sm" className="text-white" />
              ) : (
                <>
                  <span>{t('auth.login.submit')}</span>
                  <LogIn className="h-[18px] w-[18px]" />
                </>
              )}
            </button>

            <div className="mt-8 text-center text-sm" style={{ color: '#6B6B6B' }}>
              {t('auth.login.noAccount')}{' '}
              <Link
                to="/cadastro"
                className="font-bold hover:underline"
                style={{ color: COLOR_PRIMARY, letterSpacing: '0.5px' }}
              >
                {t('auth.login.register')}
              </Link>
            </div>
            <div className="mb-4 mt-3 text-center text-sm" style={{ color: '#6B6B6B' }}>
              {t('auth.login.ownerQuestion')}{' '}
              <Link
                to="/cadastro-clinica"
                className="link-action"
              >
                {t('auth.login.registerClinic')}
              </Link>
            </div>
            <div className="mb-8 text-center text-xs" style={{ color: '#9A9A9A' }}>
              <Link to="/privacidade" className="hover:underline">{t('legal.privacy')}</Link>
              {' · '}
              <Link to="/termos" className="hover:underline">{t('legal.terms')}</Link>
              {' · '}
              <Link to="/status" className="hover:underline">{t('status.title')}</Link>
            </div>
          </form>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
