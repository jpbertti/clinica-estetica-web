import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout } from '@/components/auth/AuthLayout';
import { CampoSenha } from '@/components/auth/CampoSenha';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';
import { useCaptcha } from '@/hooks/useCaptcha';
import { humanizeError, lerErro } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';
import type { EstadoLogin } from '@/types/navegacao';

type Erros = Partial<Record<'email' | 'senha', string>>;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  // Quando o login foi acionado a partir de outra tela (ex.: agendamento),
  // voltamos pra lá após autenticar, preservando o estado de navegação.
  const from = (location.state as EstadoLogin | null)?.from;
  const fromState = (location.state as EstadoLogin | null)?.fromState;
  const login = useAuth((s) => s.login);
  const isAdmin = useAuth((s) => s.isAdmin);
  const isProfissional = useAuth((s) => s.isProfissional);
  const isSuperAdmin = useAuth((s) => s.isSuperAdmin);
  const t = useT();
  const captcha = useCaptcha();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const novos: Erros = {};
    if (!emailValido(email)) novos.email = t('senha.invalidEmail');
    if (!password) novos.senha = t('autenticacao.error.passwordRequired');
    setErros(novos);
    if (Object.keys(novos).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (!captcha.pronto) {
      setError(t('autenticacao.captchaPending'));
      return;
    }

    setLoading(true);
    try {
      await login(email.trim(), password, captcha.usar());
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
    } catch (err) {
      const raw = lerErro(err).msg.toLowerCase();
      const friendly =
        raw.includes('invalid login credentials') ||
        raw.includes('invalid credentials') ||
        raw.includes('senha')
          ? t('autenticacao.error.invalidCredentials')
          : humanizeError(err, t('autenticacao.error.generic'));
      setError(friendly);
    } finally {
      setLoading(false);
    }
  };

  // E-mail ou senha errados: os dois campos ficam com a borda vermelha e apontam para o aviso.
  const bordaErro = error
    ? {
        'aria-invalid': true,
        'aria-describedby': 'login-erro',
        className: 'border-status-error focus:border-status-error focus:ring-status-error/20',
      }
    : {};

  return (
    <AuthLayout eyebrow={t('autenticacao.login.eyebrow')} title={t('autenticacao.login.title')} subtitle={t('autenticacao.login.subtitle')}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('autenticacao.email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErros((x) => ({ ...x, email: undefined }));
            setError(null);
          }}
          placeholder={t('autenticacao.login.emailPlaceholder')}
          leftIcon={<Mail className="h-4 w-4" />}
          error={erros.email}
          {...bordaErro}
        />
        <div>
          <CampoSenha
            label={t('autenticacao.password')}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErros((x) => ({ ...x, senha: undefined }));
              setError(null);
            }}
            placeholder={t('autenticacao.login.passwordPlaceholder')}
            error={erros.senha}
            {...bordaErro}
          />
          <div className="mt-2 flex justify-end">
            <Link to="/esqueci-senha" className="link-action text-sm">
              {t('autenticacao.login.forgot')}
            </Link>
          </div>
        </div>

        {captcha.widget}

        {error && <AuthAviso id="login-erro">{error}</AuthAviso>}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('autenticacao.login.submit')}
        </Button>
      </form>

      <div className="mt-10 space-y-3 border-t border-divider pt-6 text-center text-sm text-ink-muted">
        <p>
          {t('autenticacao.login.noAccount')}{' '}
          <Link to="/cadastro" className="link-action">
            {t('autenticacao.login.register')}
          </Link>
        </p>
        <p>
          {t('autenticacao.login.ownerQuestion')}{' '}
          <Link to="/cadastro-clinica" className="link-action">
            {t('autenticacao.login.tryFree')}
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
