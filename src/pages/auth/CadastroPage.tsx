import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Cake, Mail, Phone, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { mascaraTelefone } from '@/utils/format';
import { CONSENT_VERSION, registrarConsentimento } from '@/features/lgpd/consent';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { CampoSenha } from '@/components/auth/CampoSenha';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useCaptcha } from '@/hooks/useCaptcha';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';
import { hojeLocal, NASCIMENTO_MIN, nascimentoValido } from '@/features/aniversarios/nascimento';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { guardarVolta } from '@/lib/voltaDepois';
import type { EstadoLogin } from '@/types/navegacao';

type Campo = 'nome' | 'telefone' | 'nascimento' | 'email' | 'senha' | 'aceite';
type Erros = Partial<Record<Campo, string>>;

export default function CadastroPage() {
  const navigate = useNavigate();
  // Veio do meio de uma reserva: volta para lá depois de criar a conta e entrar (T-31).
  const volta = useLocation().state as EstadoLogin | null;
  const register = useAuth((s) => s.register);
  const t = useT();
  const captcha = useCaptcha();

  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [nascimento, setNascimento] = useState('');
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
    if (!nome.trim()) novos.nome = t('autenticacao.register.errName');
    if (unmasked.length < 10) novos.telefone = t('autenticacao.register.invalidPhone');
    if (!nascimentoValido(nascimento, hojeLocal())) novos.nascimento = t('autenticacao.register.invalidBirth');
    if (!emailValido(email)) novos.email = t('senha.invalidEmail');
    if (password.length < 8) novos.senha = t('senha.minSimple');
    if (!aceito) novos.aceite = t('autenticacao.register.mustAccept');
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
    try {
      const { entrou } = await register({
        nome,
        email: email.trim(),
        telefone: unmasked,
        dataNascimento: nascimento || undefined,
        password,
        aceiteTermos: CONSENT_VERSION,
        captchaToken: captcha.usar(),
      });
      // O aceite já foi gravado com a conta; com login, completa com o navegador usado.
      if (entrou) await registrarConsentimento(email.trim(), 'cadastro_cliente');
      // O link do e-mail abre em outra aba, sem o `state`: o destino fica no navegador.
      if (volta?.from) guardarVolta(volta);
      setCriada(true);
    } catch (err) {
      setError(humanizeError(err, t('autenticacao.register.fail')));
    } finally {
      setLoading(false);
    }
  };

  if (criada) {
    return (
      <AuthLayout>
        <AuthSucesso
          title={t('autenticacao.register.doneTitle')}
          acoes={
            <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true, state: volta })}>
              {t('autenticacao.login.submit')}
            </Button>
          }
        >
          <p>{t('autenticacao.register.doneBody', { email: email.trim() })}</p>
          {volta?.from && <p className="mt-3">{t('autenticacao.register.voltaReserva')}</p>}
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow={t('autenticacao.register.eyebrow')}
      title={t('autenticacao.register.title')}
      subtitle={t('autenticacao.register.subtitle')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('autenticacao.fullName')}
          autoComplete="name"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            limpar('nome');
          }}
          placeholder={t('autenticacao.register.namePlaceholder')}
          leftIcon={<User className="h-4 w-4" />}
          error={erros.nome}
        />
        <Input
          label={t('autenticacao.phone')}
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
          label={t('autenticacao.register.birth')}
          type="date"
          autoComplete="bday"
          min={NASCIMENTO_MIN}
          max={hojeLocal()}
          value={nascimento}
          onChange={(e) => {
            setNascimento(e.target.value);
            limpar('nascimento');
          }}
          leftIcon={<Cake className="h-4 w-4" />}
          hint={t('autenticacao.register.birthHint')}
          error={erros.nascimento}
          className="num"
        />
        <Input
          label={t('autenticacao.email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            limpar('email');
          }}
          placeholder={t('autenticacao.login.emailPlaceholder')}
          leftIcon={<Mail className="h-4 w-4" />}
          error={erros.email}
        />
        <CampoSenha
          label={t('autenticacao.password')}
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            limpar('senha');
          }}
          placeholder={t('autenticacao.register.passwordPlaceholder')}
          hint={t('autenticacao.register.passwordHint')}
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
              {t('autenticacao.register.accept1')}{' '}
              <Link to="/privacidade" target="_blank" className="link-action">
                {t('legal.privacy')}
              </Link>{' '}
              {t('autenticacao.register.accept2')}{' '}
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

        {captcha.widget}

        {error && <AuthAviso>{error}</AuthAviso>}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('autenticacao.register.submit')}
        </Button>
      </form>

      <div className="mt-10 space-y-3 border-t border-divider pt-6 text-center text-sm text-ink-muted">
        <p>
          {t('autenticacao.register.haveAccount')}{' '}
          <Link to="/login" state={volta} className="link-action">
            {t('autenticacao.register.login')}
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
