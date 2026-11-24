import { Link } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';

/**
 * Cabeçalho público (visitante): marca Vellora à esquerda e, à direita,
 * "Cadastre sua clínica", seletor de idioma (bandeira) e "Entrar".
 * Reutilizado na Home, Login e Cadastro.
 */
export function PublicTopBar({ className }: { className?: string }) {
  const t = useT();
  return (
    <div className={cn('flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-card', className)}>
      <img loading="eager" src="/vellora_escrito.webp" alt="Vellora" width={384} height={109} className="h-7 w-auto md:h-8" />

      <div className="flex items-center gap-2 text-sm">
        <Link
          to="/cadastro-clinica"
          className="hidden font-semibold text-primary hover:underline sm:inline"
        >
          {t('auth.login.registerClinic')} →
        </Link>
        <LanguageSwitcher />
        <Link
          to="/login"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 font-bold text-white shadow-card hover:bg-primary-600"
        >
          <LogIn className="h-4 w-4" />
          {t('auth.login.submit')}
        </Link>
      </div>
    </div>
  );
}
