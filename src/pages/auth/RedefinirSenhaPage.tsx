import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LinkIcon, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { CampoSenha } from '@/components/auth/CampoSenha';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { humanizeError, tipoDoErro } from '@/lib/errors';

type Erros = Partial<Record<'senha' | 'confirmacao', string>>;

export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const updatePassword = useAuth((s) => s.updatePassword);
  const logout = useAuth((s) => s.logout);
  const clearRecoveryMode = useAuth((s) => s.clearRecoveryMode);
  const userEmail = useAuth((s) => s.userEmail);
  const recoveryMode = useAuth((s) => s.recoveryMode);
  const isAuthenticated = useAuth((s) => s.isAuthenticated);
  // Conta criada pela clínica: o link do convite cai aqui para criar a primeira senha.
  const convite = useSearchParams()[0].get('convite') === '1';

  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [error, setError] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);

  const focarErro = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const password = pw.trim();
    const confirmPassword = confirm.trim();
    const novos: Erros = {};
    if (password.length < 8) novos.senha = t('senha.minSimple');
    if (!confirmPassword) novos.confirmacao = t('senha.confirmRequired');
    else if (password && password !== confirmPassword) novos.confirmacao = t('senha.mismatchSimple');
    setErros(novos);
    if (Object.keys(novos).length) return focarErro();

    setLoading(true);
    try {
      await updatePassword(password);
      clearRecoveryMode();
      // Desloga para garantir que o usuário entre com a nova senha
      await logout();
      setPronto(true);
    } catch (err) {
      // Senha igual à anterior: o próprio Supabase recusa (same_password).
      if (tipoDoErro(err) === 'mesmaSenha') {
        setErros({ senha: t('senha.mustDifferPrev') });
        focarErro();
        return;
      }
      setError(humanizeError(err, t('senha.resetError')));
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    clearRecoveryMode();
    await logout();
    navigate('/login', { replace: true });
  };

  if (pronto) {
    return (
      <AuthLayout>
        <AuthSucesso
          icon={<ShieldCheck />}
          title={t('senha.resetDoneTitle')}
          acoes={
            <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>
              {t('autenticacao.login.submit')}
            </Button>
          }
        >
          {t('senha.resetDoneBody')}
        </AuthSucesso>
      </AuthLayout>
    );
  }

  // Sem sessão: o link já foi usado ou venceu (o Supabase volta sem o token).
  if (!recoveryMode && !isAuthenticated) {
    return (
      <AuthLayout>
        <AuthSucesso
          icon={<LinkIcon />}
          title={t('senha.linkExpiredTitle')}
          acoes={
            <Link
              to="/esqueci-senha"
              className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-primary px-6 text-base font-semibold text-white shadow-card transition duration-fast hover:bg-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              {t('senha.linkExpiredBtn')}
            </Link>
          }
        >
          {t('senha.linkExpiredBody')}
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow={t('senha.eyebrow')}
      title={t(convite ? 'senha.inviteTitle' : 'senha.resetTitle')}
      subtitle={t(convite ? 'senha.inviteSub' : 'senha.resetSub')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {userEmail && (
          <p className="rounded-xl bg-soft-green px-4 py-3 text-sm text-ink-muted">
            {t('senha.resetFor')} <span className="font-semibold text-ink">{userEmail}</span>
          </p>
        )}
        <CampoSenha
          label={t('senha.newLabel')}
          autoComplete="new-password"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value);
            setErros((x) => ({ ...x, senha: undefined }));
          }}
          placeholder={t('senha.newPlaceholder')}
          hint={t('autenticacao.register.passwordHint')}
          error={erros.senha}
        />
        <CampoSenha
          label={t('senha.confirmNewLabel')}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            setErros((x) => ({ ...x, confirmacao: undefined }));
          }}
          placeholder={t('senha.repeatPlaceholder')}
          error={erros.confirmacao}
        />

        {error && <AuthAviso>{error}</AuthAviso>}

        <div className="space-y-3 pt-2">
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {t(convite ? 'senha.inviteBtn' : 'senha.resetBtn')}
          </Button>
          <Button type="button" variant="cancel" size="lg" className="w-full" onClick={handleCancel} disabled={loading}>
            {t('comum.cancelar')}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
