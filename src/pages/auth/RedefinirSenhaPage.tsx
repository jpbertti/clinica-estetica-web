import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { supabase } from '@/lib/supabase';

import { COLOR_PRIMARY, COLOR_BG } from '@/theme/tokens';

export default function RedefinirSenhaPage() {
  const navigate = useNavigate();
  const updatePassword = useAuth((s) => s.updatePassword);
  const logout = useAuth((s) => s.logout);
  const clearRecoveryMode = useAuth((s) => s.clearRecoveryMode);
  const userEmail = useAuth((s) => s.userEmail);

  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const password = pw.trim();
    const confirmPassword = confirm.trim();

    if (!password || !confirmPassword) {
      setError('Por favor, preencha todos os campos.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem.');
      return;
    }
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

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
          setError('A nova senha deve ser diferente da anterior.');
          setLoading(false);
          return;
        }
        // Senha diferente → prossegue
      }

      await updatePassword(password);
      setSuccess('Senha redefinida com sucesso! Faça login com sua nova senha.');
      clearRecoveryMode();
      // Desloga para garantir que o usuário entre com a nova senha
      await logout();
      setTimeout(() => navigate('/login', { replace: true }), 1800);
    } catch (err: any) {
      setError((err?.message ?? '').replace('Exception: ', '') || 'Erro ao redefinir senha.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    clearRecoveryMode();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col">
        <div className="mt-12 px-10 text-center">
          <h1
            className="font-display text-[32px] font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            Nova Senha
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6B6B6B]">
            Crie uma nova senha para acessar sua conta com segurança.
          </p>
        </div>

        <form onSubmit={submit} className="mt-12 px-8">
          <PasswordField
            label="NOVA SENHA"
            placeholder="Mínimo 6 caracteres"
            value={pw}
            onChange={setPw}
            visible={showPw}
            onToggle={() => setShowPw((v) => !v)}
          />

          <div className="mt-6">
            <PasswordField
              label="CONFIRMAR NOVA SENHA"
              placeholder="Repita sua senha"
              value={confirm}
              onChange={setConfirm}
              visible={showConfirm}
              onToggle={() => setShowConfirm((v) => !v)}
            />
          </div>

          {error && (
            <p className="mt-4 text-sm font-semibold text-status-error">{error}</p>
          )}
          {success && (
            <p
              className="mt-4 rounded-lg px-4 py-3 text-sm font-semibold text-white"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-12 flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold uppercase text-white disabled:opacity-70"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              'Redefinir Senha'
            )}
          </button>

          <div className="mt-8 mb-8 flex justify-center">
            <button
              type="button"
              onClick={handleCancel}
              className="text-sm text-[#6B6B6B] hover:underline"
            >
              Cancelar e voltar ao login
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PasswordField({
  label,
  placeholder,
  value,
  onChange,
  visible,
  onToggle,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <div>
      <p
        className="mb-2 text-xs font-bold"
        style={{ color: COLOR_PRIMARY, letterSpacing: '1.2px', fontFamily: 'Inter' }}
      >
        {label}
      </p>
      <div
        className="flex items-center gap-3 rounded-[20px] bg-white px-6 py-[14px]"
        style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.05)' }}
      >
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-[15px] text-black placeholder:text-[#B0B0B0] focus:outline-none"
        />
        <button type="button" tabIndex={-1} onClick={onToggle}>
          {visible ? (
            <Eye className="h-5 w-5" style={{ color: '#D0D0D0' }} />
          ) : (
            <EyeOff className="h-5 w-5" style={{ color: '#D0D0D0' }} />
          )}
        </button>
      </div>
    </div>
  );
}
