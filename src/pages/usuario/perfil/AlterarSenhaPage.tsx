import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/stores/auth';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_BG = '#F6F4EF';
const COLOR_ACCENT = '#C7A36B';

export default function AlterarSenhaPage() {
  const navigate = useNavigate();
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
      setError('Por favor, preencha todos os campos.');
      return;
    }
    if (next === current) {
      setError('A nova senha deve ser diferente da atual.');
      return;
    }
    if (next !== confirm) {
      setError('A nova senha e a confirmação não coincidem.');
      return;
    }
    if (next.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (!userId) {
      setError('Sessão expirada. Por favor, saia e entre novamente.');
      return;
    }

    setLoading(true);
    try {
      await changePassword(current, next);
      setSuccess('Senha alterada com sucesso!');
      setTimeout(() => navigate(-1), 1500);
    } catch (err: any) {
      setError(err?.message ?? 'Erro ao alterar a senha.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-2xl pb-10">
        <header className="relative flex items-center px-4 py-3">
          <button
            onClick={() => navigate(-1)}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Alterar Senha
          </h1>
        </header>
        <div className="mx-4 mt-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <form onSubmit={submit} className="space-y-6 px-6 py-6">
          <div>
            <h2
              className="font-display text-2xl font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              Segurança da Conta
            </h2>
            <p className="mt-2 text-sm text-gray-500">
              Escolha uma senha forte para manter sua conta protegida.
            </p>
          </div>

          <PasswordField
            label="SENHA ATUAL"
            value={current}
            onChange={setCurrent}
            visible={showCurrent}
            onToggle={() => setShowCurrent((v) => !v)}
          />
          <PasswordField
            label="NOVA SENHA"
            value={next}
            onChange={setNext}
            visible={showNext}
            onToggle={() => setShowNext((v) => !v)}
            placeholder="Mínimo 6 caracteres"
          />
          <PasswordField
            label="REPETIR NOVA SENHA"
            value={confirm}
            onChange={setConfirm}
            visible={showConfirm}
            onToggle={() => setShowConfirm((v) => !v)}
          />

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
          {success && (
            <p
              className="rounded-lg px-4 py-3 text-sm font-semibold text-white"
              style={{ backgroundColor: '#16A34A' }}
            >
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white disabled:opacity-70"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              'Salvar Nova Senha'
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
        className="mb-2 text-xs font-bold tracking-[1.2px]"
        style={{ color: '#374151' }}
      >
        {label}
      </p>
      <div
        className="flex items-center gap-3 rounded-[15px] bg-white px-5 py-[14px]"
        style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.05)' }}
      >
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? '••••••••'}
          className="w-full bg-transparent text-sm placeholder:text-gray-400 focus:outline-none"
        />
        <button type="button" tabIndex={-1} onClick={onToggle}>
          {visible ? (
            <Eye className="h-5 w-5 text-gray-400" />
          ) : (
            <EyeOff className="h-5 w-5 text-gray-400" />
          )}
        </button>
      </div>
    </div>
  );
}
