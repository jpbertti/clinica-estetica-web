import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { AuthAviso, AuthLayout } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { codigoValido } from '@/lib/mfa';
import { destinoAposLogin } from '@/lib/destinoAposLogin';
import { esquecerVolta, lerVolta } from '@/lib/voltaDepois';
import type { EstadoLogin } from '@/types/navegacao';

/**
 * Segunda etapa do login, para quem ligou a verificação em duas etapas:
 * o código de 6 dígitos do app autenticador (Google Authenticator ou outro).
 */
export default function VerificarCodigoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [volta] = useState(() => {
    const estado = location.state as EstadoLogin | null;
    return estado?.from ? estado : lerVolta();
  });
  const from = volta?.from;
  const fromState = volta?.fromState;
  const verificar = useAuth((s) => s.verificarCodigo2fa);
  const logout = useAuth((s) => s.logout);
  const t = useT();

  const [codigo, setCodigo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!codigoValido(codigo)) {
      setError(t('autenticacao.codigo.invalido'));
      return;
    }
    setLoading(true);
    try {
      await verificar(codigo.replace(/\s/g, ''));
      const destino = destinoAposLogin(from);
      if (destino !== from) esquecerVolta();
      navigate(destino, { replace: true, state: destino === from ? fromState : undefined });
    } catch (err) {
      setError(humanizeError(err, t('autenticacao.codigo.errado')));
      setCodigo('');
    } finally {
      setLoading(false);
    }
  };

  const sair = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout
      eyebrow={t('autenticacao.codigo.eyebrow')}
      title={t('autenticacao.codigo.title')}
      subtitle={t('autenticacao.codigo.subtitle')}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          label={t('autenticacao.codigo.label')}
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9 ]*"
          maxLength={7}
          autoFocus
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value.replace(/[^\d ]/g, ''));
            setError(null);
          }}
          placeholder="000 000"
          leftIcon={<ShieldCheck className="h-4 w-4" />}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'codigo-erro' : undefined}
        />

        {error && <AuthAviso id="codigo-erro">{error}</AuthAviso>}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {t('autenticacao.codigo.submit')}
        </Button>
      </form>

      <div className="mt-10 space-y-3 border-t border-divider pt-6 text-center text-sm text-ink-muted">
        <p>{t('autenticacao.codigo.semAcesso')}</p>
        <button type="button" onClick={sair} className="link-action">
          {t('autenticacao.codigo.sair')}
        </button>
      </div>
    </AuthLayout>
  );
}
