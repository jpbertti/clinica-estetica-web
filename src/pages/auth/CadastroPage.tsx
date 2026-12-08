import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Phone, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { mascaraTelefone } from '@/utils/format';
import { registrarConsentimento } from '@/features/lgpd/consent';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { CampoSenha } from '@/components/auth/CampoSenha';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

type Campo = 'nome' | 'telefone' | 'email' | 'senha' | 'aceite';
type Erros = Partial<Record<Campo, string>>;

export default function CadastroPage() {
  const navigate = useNavigate();
  const register = useAuth((s) => s.register);
  const t = useT();

  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [aceito, setAceito] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [error, setError] = useState<string | null>(null);
  const [criada, setCriada] = useState(false);

  const limpar = (c: Campo) => setErros((x) => ({ ...x, [c]: undefined }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const unmasked = telefone.replace(/\D/g, '');
    const novos: Erros = {};
    if (!nome.trim()) novos.nome = t('auth.register.errName');
    if (unmasked.length < 10) novos.telefone = t('auth.register.invalidPhone');
    if (!emailValido(email)) novos.email = t('pwd.invalidEmail');
    if (password.length < 8) novos.senha = t('pwd.minSimple');
    if (!aceito) novos.aceite = t('auth.register.mustAccept');
    setErros(novos);
    if (Object.keys(novos).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    setLoading(true);
    try {
      await register({ nome, email: email.trim(), telefone: unmasked, password });
      await registrarConsentimento(email.trim(), 'cadastro_cliente');
      setCriada(true);
    } catch (err) {
      setError(humanizeError(err, t('auth.register.fail')));
    } finally {
      setLoading(false);
    }
  };

  if (criada) {
    return (
      <AuthLayout>
        <AuthSucesso
          title={t('auth.register.doneTitle')}
          acoes={
            <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>
              {t('auth.login.submit')}
            </Button>
          }
        >
          {t('auth.register.doneBody', { email: email.trim() })}
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow={t('auth.register.eyebrow')}
      title={t('auth.register.title')}
      subtitle={t('auth.register.subtitle')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('auth.fullName')}
          autoComplete="name"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            limpar('nome');
          }}
          placeholder={t('auth.register.namePlaceholder')}
          leftIcon={<User className="h-4 w-4" />}
          error={erros.nome}
        />
        <Input
          label={t('auth.phone')}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={telefone}
          onChange={(e) => {
            setTelefone(mascaraTelefone(e.target.value));
            limpar('telefone');
          }}
          placeholder="(11) 98765-4321"
          leftIcon={<Phone className="h-4 w-4" />}
          error={erros.telefone}
          className="num"
        />
        <Input
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            limpar('email');
          }}
          placeholder={t('auth.login.emailPlaceholder')}
          leftIcon={<Mail className="h-4 w-4" />}
          error={erros.email}
        />
        <CampoSenha
          label={t('auth.password')}
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            limpar('senha');
          }}
          placeholder={t('auth.register.passwordPlaceholder')}
          hint={t('auth.register.passwordHint')}
          error={erros.senha}
        />

        <div>
          <label
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border bg-bg-card p-4 text-sm text-ink-muted transition-colors',
              erros.aceite ? 'border-status-error' : 'border-divider',
            )}
          >
            <input
              type="checkbox"
              checked={aceito}
              onChange={(e) => {
                setAceito(e.target.checked);
                limpar('aceite');
              }}
              aria-invalid={erros.aceite ? true : undefined}
              aria-describedby={erros.aceite ? 'aceite-err' : undefined}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            />
            <span>
              {t('auth.register.accept1')}{' '}
              <Link to="/privacidade" target="_blank" className="link-action">
                {t('legal.privacy')}
              </Link>{' '}
              {t('auth.register.accept2')}{' '}
              <Link to="/termos" target="_blank" className="link-action">
                {t('legal.terms')}
              </Link>
              .
            </span>
          </label>
          {erros.aceite && (
            <p id="aceite-err" className="mt-1 text-xs text-status-error">
              {erros.aceite}
            </p>
          )}
        </div>

        {error && <AuthAviso>{error}</AuthAviso>}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('auth.register.submit')}
        </Button>
      </form>

      <div className="mt-10 space-y-3 border-t border-divider pt-6 text-center text-sm text-ink-muted">
        <p>
          {t('auth.register.haveAccount')}{' '}
          <Link to="/login" className="link-action">
            {t('auth.register.login')}
          </Link>
        </p>
        <p>
          {t('auth.login.ownerQuestion')}{' '}
          <Link to="/cadastro-clinica" className="link-action">
            {t('auth.login.tryFree')}
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
