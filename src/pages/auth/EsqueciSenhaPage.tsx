import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, MailCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';
import { useCaptcha } from '@/hooks/useCaptcha';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

export default function EsqueciSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const captcha = useCaptcha();
  const requestPasswordRecovery = useAuth((s) => s.requestPasswordRecovery);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [erroCampo, setErroCampo] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);

  const enviar = async () => {
    setError(null);
    if (!emailValido(email)) {
      setErroCampo(t('senha.invalidEmail'));
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (!captcha.pronto) {
      setError(t('autenticacao.captchaPending'));
      return;
    }
    setLoading(true);
    try {
      await requestPasswordRecovery(email.trim(), captcha.usar());
      setEnviado(true);
    } catch (err) {
      setError(humanizeError(err, t('senha.sendLinkError')));
    } finally {
      setLoading(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    enviar();
  };

  if (enviado) {
    return (
      <AuthLayout>
        <AuthSucesso
          icon={<MailCheck />}
          title={t('senha.sentTitle')}
          acoes={
            <>
              <Button size="lg" className="w-full" onClick={() => navigate('/login')}>
                {t('senha.backToLogin')}
              </Button>
              {/* Reenviar também passa pelo CAPTCHA (o token anterior já foi usado). */}
              {captcha.widget}
              {error && <AuthAviso>{error}</AuthAviso>}
              <Button variant="text" className="w-full" loading={loading} onClick={enviar}>
                {t('senha.sendAgain')}
              </Button>
            </>
          }
        >
          <p>{t('senha.sentBody', { email: email.trim() })}</p>
          <p className="mt-2 text-sm">{t('senha.sentSpam')}</p>
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      voltar={{ to: '/login', label: t('senha.backToLogin') }}
      eyebrow={t('senha.eyebrow')}
      title={t('senha.forgotTitle')}
      subtitle={t('senha.forgotSub')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('senha.emailLabel')}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErroCampo(undefined);
          }}
          placeholder={t('autenticacao.login.emailPlaceholder')}
          leftIcon={<Mail className="h-4 w-4" />}
          error={erroCampo}
        />
        {captcha.widget}
        {error && <AuthAviso>{error}</AuthAviso>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('senha.sendLink')}
        </Button>
      </form>
    </AuthLayout>
  );
}
