import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { BottomNav } from '@/components/layouts/BottomNav';
import { PublicTopBar } from '@/components/common/PublicTopBar';
import { phoneMask } from '@/utils/format';
import { registrarConsentimento } from '@/features/lgpd/consent';
import { useT } from '@/i18n';

import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG, COLOR_INK_MUTED } from '@/theme/tokens';
const COLOR_SOFT_GREEN = COLOR_INK_MUTED;

export default function CadastroPage() {
  const navigate = useNavigate();
  const register = useAuth((s) => s.register);
  const t = useT();

  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [aceito, setAceito] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!nome.trim() || !telefone.trim() || !email.trim() || !password) {
      setError(t('auth.register.fillRequired'));
      return;
    }
    const unmasked = telefone.replace(/\D/g, '');
    if (unmasked.length < 10) {
      setError(t('auth.register.invalidPhone'));
      return;
    }
    if (!aceito) {
      setError(t('auth.register.mustAccept'));
      return;
    }

    setLoading(true);
    try {
      await register({ nome, email: email.trim(), telefone: unmasked, password });
      await registrarConsentimento(email.trim(), 'cadastro_cliente');
      setSuccess(t('auth.register.success'));
      setTimeout(() => navigate('/login'), 1500);
    } catch (err: any) {
      setError((err?.message ?? '').replace('Exception: ', '') || t('auth.register.fail'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen pb-20" style={{ backgroundColor: COLOR_BG }}>
      {/* Cabeçalho na largura da home (landing) */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-6">
        <PublicTopBar />
      </div>

      <div className="mx-auto flex w-full max-w-xl flex-col px-4 pb-6 md:px-6">
        <div className="mt-6">
          <h1
            className="font-display text-[36px] font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('auth.register.title')}
          </h1>
          <p
            className="mt-2 text-sm font-light"
            style={{ color: COLOR_SOFT_GREEN }}
          >
            {t('auth.register.subtitle')}
          </p>
        </div>

        <form onSubmit={submit} className="mt-8 space-y-4">
          <Field
            label={t('auth.fullName')}
            icon={<User className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
            placeholder={t('auth.register.namePlaceholder')}
            value={nome}
            onChange={setNome}
          />

          <Field
            label={t('auth.phone')}
            icon={<Phone className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
            placeholder="(00) 00000-0000"
            value={telefone}
            onChange={(v) => setTelefone(phoneMask(v))}
            inputMode="tel"
          />

          <Field
            label={t('auth.email')}
            icon={<Mail className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
            placeholder="seuemail@exemplo.com"
            value={email}
            onChange={setEmail}
            type="email"
          />

          <Field
            label={t('auth.password')}
            icon={<Lock className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
            placeholder={t('auth.register.passwordPlaceholder')}
            value={password}
            onChange={setPassword}
            type={showPassword ? 'text' : 'password'}
            right={
              <button type="button" tabIndex={-1} onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? (
                  <Eye className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                ) : (
                  <EyeOff className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                )}
              </button>
            }
          />

          <label className="flex items-start gap-2 text-[13px]" style={{ color: '#6B6B6B' }}>
            <input
              type="checkbox"
              checked={aceito}
              onChange={(e) => setAceito(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]"
            />
            <span>
              {t('auth.register.accept1')}{' '}
              <Link to="/privacidade" target="_blank" className="font-bold hover:underline" style={{ color: COLOR_PRIMARY }}>
                {t('legal.privacy')}
              </Link>{' '}
              {t('auth.register.accept2')}{' '}
              <Link to="/termos" target="_blank" className="font-bold hover:underline" style={{ color: COLOR_PRIMARY }}>
                {t('legal.terms')}
              </Link>.
            </span>
          </label>

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
          {success && (
            <p className="rounded-lg bg-[#305F47] px-4 py-3 text-sm font-semibold text-white">
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white disabled:opacity-70"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              t('auth.register.submit')
            )}
          </button>

          <div className="pt-6 text-center text-sm" style={{ color: '#6B6B6B' }}>
            {t('auth.register.haveAccount')}{' '}
            <Link to="/login" className="font-bold hover:underline" style={{ color: COLOR_PRIMARY }}>
              {t('auth.register.login')}
            </Link>
          </div>
        </form>
      </div>
      <BottomNav />
    </div>
  );
}

function Field({
  label,
  icon,
  placeholder,
  value,
  onChange,
  type = 'text',
  right,
  inputMode,
}: {
  label: string;
  icon: React.ReactNode;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  right?: React.ReactNode;
  inputMode?: 'text' | 'tel' | 'email' | 'numeric' | 'decimal';
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <p
        className="mb-2 ml-1 text-xs font-bold"
        style={{ color: COLOR_ACCENT, letterSpacing: '2px', fontFamily: 'Inter' }}
      >
        {label}
      </p>
      <div
        className="flex items-center gap-3 rounded-[15px] bg-white px-4 py-[14px] transition-all duration-200"
        style={{
          border: `${focused ? 2 : 1}px solid ${focused ? COLOR_ACCENT : `${COLOR_PRIMARY}1A`}`,
          boxShadow: focused ? `0 4px 15px 2px ${COLOR_ACCENT}33` : 'none',
        }}
      >
        {icon}
        <input
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          className="w-full bg-transparent text-[15px] font-medium text-black focus:outline-none"
          style={{ ['--ph-color' as any]: `${COLOR_SOFT_GREEN}66` }}
        />
        {right}
      </div>
    </div>
  );
}
