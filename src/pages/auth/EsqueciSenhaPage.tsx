import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, MailCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

export default function EsqueciSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const requestPasswordRecovery = useAuth((s) => s.requestPasswordRecovery);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [erroCampo, setErroCampo] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);

  const enviar = async () => {
    setError(null);
    if (!emailValido(email)) {
      setErroCampo(t('pwd.invalidEmail'));
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setLoading(true);
    try {
      await requestPasswordRecovery(email.trim());
      setEnviado(true);
    } catch (err: any) {
      setError(humanizeError(err, t('pwd.sendLinkError')));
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
          title={t('pwd.sentTitle')}
          acoes={
            <>
              <Button size="lg" className="w-full" onClick={() => navigate('/login')}>
                {t('pwd.backToLogin')}
              </Button>
              <Button variant="text" className="w-full" loading={loading} onClick={enviar}>
                {t('pwd.sendAgain')}
              </Button>
            </>
          }
        >
          <p>{t('pwd.sentBody', { email: email.trim() })}</p>
          <p className="mt-2 text-sm">{t('pwd.sentSpam')}</p>
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      voltar={{ to: '/login', label: t('pwd.backToLogin') }}
      eyebrow={t('pwd.eyebrow')}
      title={t('pwd.forgotTitle')}
      subtitle={t('pwd.forgotSub')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('pwd.emailLabel')}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErroCampo(undefined);
          }}
          placeholder={t('auth.login.emailPlaceholder')}
          leftIcon={<Mail className="h-4 w-4" />}
          error={erroCampo}
        />
        {error && <AuthAviso>{error}</AuthAviso>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('pwd.sendLink')}
        </Button>
      </form>
    </AuthLayout>
  );
}
