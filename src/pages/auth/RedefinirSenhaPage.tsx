import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout, AuthSucesso } from '@/components/auth/AuthLayout';
import { CampoSenha } from '@/components/auth/CampoSenha';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

type Erros = Partial<Record<'senha' | 'confirmacao', string>>;

export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const updatePassword = useAuth((s) => s.updatePassword);
  const logout = useAuth((s) => s.logout);
  const clearRecoveryMode = useAuth((s) => s.clearRecoveryMode);
  const userEmail = useAuth((s) => s.userEmail);
  const senhaConfere = useAuth((s) => s.senhaConfere);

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
      // Verifica se a nova senha é igual à atual tentando logar com ela
      if (userEmail) {
        if (await senhaConfere(password)) {
          // Login funcionou → senha igual
          setErros({ senha: t('senha.mustDifferPrev') });
          focarErro();
          return;
        }
        // Senha diferente → prossegue
      }

      await updatePassword(password);
      clearRecoveryMode();
      // Desloga para garantir que o usuário entre com a nova senha
      await logout();
      setPronto(true);
    } catch (err) {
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

  return (
    <AuthLayout eyebrow={t('senha.eyebrow')} title={t('senha.resetTitle')} subtitle={t('senha.resetSub')}>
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
            {t('senha.resetBtn')}
          </Button>
          <Button type="button" variant="cancel" size="lg" className="w-full" onClick={handleCancel} disabled={loading}>
            {t('comum.cancelar')}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
