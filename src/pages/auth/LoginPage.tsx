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
import { destinoAposLogin } from '@/lib/destinoAposLogin';
import { esquecerVolta, guardarVolta, lerVolta } from '@/lib/voltaDepois';
import type { EstadoLogin } from '@/types/navegacao';
import { focarPrimeiroErro } from '@/lib/focarErro';

type Erros = Partial<Record<'email' | 'senha', string>>;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  // Quando o login foi acionado a partir de outra tela (ex.: agendamento),
  // voltamos pra lá após autenticar, preservando o estado de navegação.
  // Quem criou a conta no meio da reserva volta pelo destino guardado (T-31).
  const [volta] = useState(() => {
    const estado = location.state as EstadoLogin | null;
    return estado?.from ? estado : lerVolta();
  });
  const from = volta?.from;
  const fromState = volta?.fromState;
  // Veio de uma tela que pede login (ex.: favoritar clínica): mostra o motivo.
  const aviso = (location.state as EstadoLogin | null)?.aviso;
  const login = useAuth((s) => s.login);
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
      focarPrimeiroErro();
      return;
    }
    if (!captcha.pronto) {
      setError(t('autenticacao.captchaPending'));
      return;
    }

    setLoading(true);
    // O guard das rotas também lê o destino assim que a sessão abre.
    if (from) guardarVolta({ from, fromState });
    try {
      const etapa = await login(email.trim(), password, captcha.usar());
      if (etapa === 'codigo') {
        // Conta com verificação em duas etapas: falta o código do app autenticador.
        navigate('/verificar-codigo', { replace: true, state: { from, fromState } });
        return;
      }
      const destino = destinoAposLogin(from);
      if (destino !== from) esquecerVolta();
      navigate(destino, { replace: true, state: destino === from ? fromState : undefined });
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
        {aviso && <AuthAviso tom="info">{aviso}</AuthAviso>}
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
          <Link to="/cadastro" state={from ? ({ from, fromState } satisfies EstadoLogin) : undefined} className="link-action">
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
