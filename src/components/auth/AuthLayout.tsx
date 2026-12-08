import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { Ornament } from '@/components/common/Ornament';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

/**
 * Moldura das telas de entrada (login, cadastro, esqueci e redefinir senha).
 * Celular: marca no topo, formulário no centro e rodapé com os links legais.
 * Computador: o formulário à esquerda e a imagem da Vellora à direita.
 */
export function AuthLayout({
  eyebrow,
  title,
  subtitle,
  voltar,
  children,
  rodape = true,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: ReactNode;
  /** Link "voltar" acima do título. */
  voltar?: { to: string; label: string };
  children: ReactNode;
  rodape?: boolean;
}) {
  const t = useT();
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-2">
      <div className="flex min-h-dvh flex-col px-4 pb-6 pt-6 md:px-6">
        <header className="mx-auto flex w-full max-w-md items-center justify-between gap-3">
          <Link to="/" aria-label={t('autenticacao.home')}>
            <img loading="eager" decoding="async" src="/vellora_escrito.webp" alt="Vellora" width={384} height={109} className="h-7 w-auto" />
          </Link>
          <LanguageSwitcher />
        </header>

        <main className="anim-page mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          {voltar && (
            <Link to={voltar.to} className="link-action mb-6 inline-flex items-center gap-2 self-start text-sm">
              <ArrowLeft className="h-4 w-4" />
              {voltar.label}
            </Link>
          )}
          {title && (
            <div className="mb-8">
              {eyebrow && <p className="eyebrow">{eyebrow}</p>}
              <h1 className="font-display text-3xl font-bold leading-tight text-primary md:text-4xl">{title}</h1>
              {subtitle && <p className="mt-2 text-base text-ink-muted">{subtitle}</p>}
            </div>
          )}
          {children}
        </main>

        {rodape && (
          <footer className="mx-auto w-full max-w-md text-center text-xs text-ink-muted">
            <Link to="/privacidade" className="hover:text-primary hover:underline">{t('legal.privacy')}</Link>
            {' · '}
            <Link to="/termos" className="hover:text-primary hover:underline">{t('legal.terms')}</Link>
            {' · '}
            <Link to="/status" className="hover:text-primary hover:underline">{t('status.title')}</Link>
          </footer>
        )}
      </div>

      <ImagemLateral />
    </div>
  );
}

/** Imagem da Vellora à direita, só no computador (telas de entrada e cadastro da clínica). */
export function ImagemLateral() {
  return (
    <aside aria-hidden className="relative hidden overflow-hidden bg-primary lg:sticky lg:top-0 lg:block lg:h-dvh">
      <img loading="lazy" decoding="async" src="/landing/hero.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-right" />
    </aside>
  );
}

/** Erro que não é de um campo só (ex.: e-mail ou senha errados, falha do servidor). */
export function AuthAviso({ children, tom = 'erro', id }: { children: ReactNode; tom?: 'erro' | 'info'; id?: string }) {
  return (
    <p
      id={id}
      role={tom === 'erro' ? 'alert' : 'status'}
      className={cn(
        'anim-fade rounded-xl px-4 py-3 text-sm font-semibold',
        tom === 'erro' ? 'bg-status-error-light text-status-error' : 'bg-soft-green text-primary',
      )}
    >
      {children}
    </p>
  );
}

/** Fim de um fluxo de entrada (conta criada, link enviado, senha trocada). */
export function AuthSucesso({
  icon,
  title,
  children,
  acoes,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  acoes: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div
        aria-hidden
        className="anim-pop flex h-20 w-20 items-center justify-center rounded-full bg-primary text-white shadow-elev [&>svg]:h-10 [&>svg]:w-10"
      >
        {icon ?? <Check />}
      </div>
      <h1 className="anim-fade mt-6 font-display text-3xl font-bold leading-tight text-primary">{title}</h1>
      {children && <div className="anim-fade mt-3 text-base leading-relaxed text-ink-muted">{children}</div>}
      <Ornament className="anim-fade my-10" />
      <div className="w-full space-y-3">{acoes}</div>
    </div>
  );
}
