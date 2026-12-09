import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/common/PageHeader';

import { humanizeError } from '@/lib/errors';
import { useCaptcha } from '@/hooks/useCaptcha';

export default function AlterarSenhaPage() {
  const navigate = useNavigate();
  const t = useT();
  const captcha = useCaptcha();
  const changePassword = useAuth((s) => s.changePassword);
  const userId = useAuth((s) => s.userId);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!current.trim() || !next.trim() || !confirm.trim()) {
      setError(t('senha.fillAll'));
      return;
    }
    if (next === current) {
      setError(t('senha.mustDiffer'));
      return;
    }
    if (next !== confirm) {
      setError(t('senha.mismatch'));
      return;
    }
    if (next.length < 8) {
      setError(t('senha.min'));
      return;
    }
    if (!userId) {
      setError(t('senha.sessionExpired'));
      return;
    }
    if (!captcha.pronto) {
      setError(t('autenticacao.captchaPending'));
      return;
    }

    setLoading(true);
    try {
      await changePassword(current, next, captcha.usar());
      setSuccess(t('senha.changed'));
      setTimeout(() => navigate(-1), 1500);
    } catch (err) {
      setError(humanizeError(err, t('senha.changeError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-3xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('senha.changeTitle')} className="mb-0" />
        </div>

        <form onSubmit={submit} className="space-y-6 py-6 px-4 md:px-6 lg:px-8">
          <div>
            <h2
              className="font-display text-2xl font-bold text-primary"
            >
              {t('senha.securityHeading')}
            </h2>
            <p className="mt-2 text-sm text-ink-light">
              {t('senha.securitySub')}
            </p>
          </div>

          <PasswordField
            label={t('senha.currentLabel')}
            value={current}
            onChange={setCurrent}
            visible={showCurrent}
            onToggle={() => setShowCurrent((v) => !v)}
          />
          <PasswordField
            label={t('senha.newLabel')}
            value={next}
            onChange={setNext}
            visible={showNext}
            onToggle={() => setShowNext((v) => !v)}
            placeholder={t('senha.minPlaceholder')}
          />
          <PasswordField
            label={t('senha.repeatLabel')}
            value={confirm}
            onChange={setConfirm}
            visible={showConfirm}
            onToggle={() => setShowConfirm((v) => !v)}
          />

          {captcha.widget}

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
          {success && (
            <p
              className="rounded-lg px-4 py-3 text-sm font-semibold text-white bg-primary"
            >
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl h-12 text-base font-semibold text-white disabled:opacity-70 bg-primary"
          >
            {loading ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('senha.saveNew')
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggle,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  visible: boolean;
  onToggle: () => void;
  placeholder?: string;
}) {
  return (
    <div>
      <p
        className="label"
      >
        {label}
      </p>
      <div className="input-shell">
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? '••••••••'}
        />
        <button type="button" tabIndex={-1} onClick={onToggle}>
          {visible ? (
            <Eye className="h-5 w-5 text-ink-light" />
          ) : (
            <EyeOff className="h-5 w-5 text-ink-light" />
          )}
        </button>
      </div>
    </div>
  );
}
