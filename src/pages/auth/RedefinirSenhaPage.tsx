import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { supabase } from '@/lib/supabase';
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
    if (password.length < 6) novos.senha = t('pwd.min6Simple');
    if (!confirmPassword) novos.confirmacao = t('pwd.confirmRequired');
    else if (password && password !== confirmPassword) novos.confirmacao = t('pwd.mismatchSimple');
    setErros(novos);
    if (Object.keys(novos).length) return focarErro();

    setLoading(true);
    try {
      // Verifica se a nova senha é igual à atual tentando logar com ela
      if (userEmail) {
        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password,
        });
        if (!loginErr) {
          // Login funcionou → senha igual
          setErros({ senha: t('pwd.mustDifferPrev') });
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
    } catch (err: any) {
      setError(humanizeError(err, t('pwd.resetError')));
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
          title={t('pwd.resetDoneTitle')}
          acoes={
            <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>
              {t('auth.login.submit')}
            </Button>
          }
        >
          {t('pwd.resetDoneBody')}
        </AuthSucesso>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout eyebrow={t('pwd.eyebrow')} title={t('pwd.resetTitle')} subtitle={t('pwd.resetSub')}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {userEmail && (
          <p className="rounded-xl bg-soft-green px-4 py-3 text-sm text-ink-muted">
            {t('pwd.resetFor')} <span className="font-semibold text-ink">{userEmail}</span>
          </p>
        )}
        <CampoSenha
          label={t('pwd.newLabel')}
          autoComplete="new-password"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value);
            setErros((x) => ({ ...x, senha: undefined }));
          }}
          placeholder={t('pwd.newPlaceholder')}
          hint={t('auth.register.passwordHint')}
          error={erros.senha}
        />
        <CampoSenha
          label={t('pwd.confirmNewLabel')}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            setErros((x) => ({ ...x, confirmacao: undefined }));
          }}
          placeholder={t('pwd.repeatPlaceholder')}
          error={erros.confirmacao}
        />

        {error && <AuthAviso>{error}</AuthAviso>}

        <div className="space-y-3 pt-2">
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {t('pwd.resetBtn')}
          </Button>
          <Button type="button" variant="cancel" size="lg" className="w-full" onClick={handleCancel} disabled={loading}>
            {t('common.cancelar')}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
