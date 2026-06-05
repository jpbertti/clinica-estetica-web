import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, LogIn, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { BottomNav } from '@/components/layouts/BottomNav';
import { cn } from '@/lib/cn';

import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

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
  const { logoUrl } = useAppConfig();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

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
        // Cliente: se veio de uma tela específica, retorna pra ela.
        navigate(from ?? '/', { replace: true, state: fromState });
      }
    } catch (err: any) {
      const raw = (err?.message ?? '').toLowerCase();
      const friendly =
        raw.includes('invalid login credentials') ||
        raw.includes('invalid credentials') ||
        raw.includes('senha')
          ? 'Senha ou e-mail inválido. Tente novamente.'
          : err?.message ?? 'Falha ao entrar. Tente novamente.';
      setError(friendly);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen pb-20" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col">
        {/* Hero image (300px, rounded 30px, with gradient overlay) */}
        <div className="p-5">
          <div className="relative h-[300px] overflow-hidden rounded-[30px]">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center"
                style={{
                  background: `linear-gradient(135deg, ${COLOR_PRIMARY} 0%, ${COLOR_PRIMARY}cc 100%)`,
                }}
              >
                <div
                  className="flex h-20 w-20 items-center justify-center rounded-full"
                  style={{ background: `${COLOR_ACCENT}33`, border: `1.5px solid ${COLOR_ACCENT}` }}
                >
                  <Sparkles className="h-10 w-10" style={{ color: COLOR_ACCENT }} />
                </div>
              </div>
            )}
            {/* Gradient overlay (bottom -> transparent) */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: 'linear-gradient(to top, rgba(0,0,0,0.10), transparent)',
              }}
            />
          </div>
        </div>

        {/* Form */}
        <div className="px-8">
          <h1
            className="font-display text-[32px] font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            Seja Bem-Vinda(o)
          </h1>
          <p className="mt-2 text-sm text-[#6B6B6B]">
            Entre em sua conta para gerenciar seus agendamentos.
          </p>

          <form onSubmit={submit} className="mt-8">
            {/* EMAIL */}
            <p
              className="text-xs font-bold"
              style={{ color: COLOR_ACCENT, letterSpacing: '2px', fontFamily: 'Inter' }}
            >
              E-MAIL
            </p>
            <div
              className={cn(
                'mt-2 flex items-center gap-3 rounded-[15px] bg-white px-4 py-[14px] transition-all duration-200'
              )}
              style={{
                border: `2px solid ${emailFocused ? COLOR_ACCENT : 'transparent'}`,
                boxShadow: emailFocused
                  ? `0 4px 15px 2px ${COLOR_ACCENT}33`
                  : '0 4px 15px rgba(0,0,0,0.05)',
              }}
            >
              <Mail className="h-5 w-5 shrink-0" style={{ color: COLOR_PRIMARY }} />
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setEmailFocused(true)}
                onBlur={() => setEmailFocused(false)}
                placeholder="exemplo@email.com"
                className="w-full bg-transparent text-[15px] font-medium text-black placeholder:text-[#B0B0B0] focus:outline-none"
              />
            </div>

            {/* SENHA */}
            <p
              className="mt-4 text-xs font-bold"
              style={{ color: COLOR_ACCENT, letterSpacing: '2px', fontFamily: 'Inter' }}
            >
              SENHA
            </p>
            <div
              className={cn(
                'mt-2 flex items-center gap-3 rounded-[15px] bg-white px-4 py-[14px] transition-all duration-200'
              )}
              style={{
                border: `2px solid ${passwordFocused ? COLOR_ACCENT : 'transparent'}`,
                boxShadow: passwordFocused
                  ? `0 4px 15px 2px ${COLOR_ACCENT}33`
                  : '0 4px 15px rgba(0,0,0,0.05)',
              }}
            >
              <Lock className="h-5 w-5 shrink-0" style={{ color: COLOR_PRIMARY }} />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                placeholder="••••••••"
                className="w-full bg-transparent text-[15px] font-medium text-black placeholder:text-[#B0B0B0] focus:outline-none"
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
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-[15px] py-4 text-base font-bold tracking-wide text-white disabled:opacity-70"
              style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
            >
              {loading ? (
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <>
                  <span>Entrar</span>
                  <LogIn className="h-[18px] w-[18px]" />
                </>
              )}
            </button>

            <div className="mt-8 text-center text-sm" style={{ color: '#6B6B6B' }}>
              Não possui uma conta?{' '}
              <Link
                to="/cadastro"
                className="font-bold hover:underline"
                style={{ color: COLOR_PRIMARY, letterSpacing: '0.5px' }}
              >
                Registre-se
              </Link>
            </div>
            <div className="mb-4 mt-3 text-center text-sm" style={{ color: '#6B6B6B' }}>
              É dono de uma clínica?{' '}
              <Link
                to="/cadastro-clinica"
                className="font-bold hover:underline"
                style={{ color: COLOR_ACCENT, letterSpacing: '0.5px' }}
              >
                Cadastre sua clínica
              </Link>
            </div>
            <div className="mb-8 text-center text-xs" style={{ color: '#9A9A9A' }}>
              <Link to="/privacidade" className="hover:underline">Política de Privacidade</Link>
              {' · '}
              <Link to="/termos" className="hover:underline">Termos de Uso</Link>
            </div>
          </form>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
