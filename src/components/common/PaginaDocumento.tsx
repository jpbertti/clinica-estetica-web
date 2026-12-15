import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useT } from '@/i18n';

/**
 * Moldura das páginas públicas de leitura (documentos legais e Status), no mesmo
 * cabeçalho das telas de entrada: marca à esquerda, idioma à direita; depois o
 * link de voltar, o eyebrow e o título.
 */
export function PaginaDocumento({
  eyebrow,
  title,
  voltarPara = '/login',
  children,
}: {
  eyebrow: string;
  title: string;
  voltarPara?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="min-h-dvh bg-bg px-4 pb-10 pt-6 md:px-6">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        <Link to="/" aria-label={t('autenticacao.home')}>
          <img loading="eager" decoding="async" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="h-7 w-auto" />
        </Link>
        <LanguageSwitcher />
      </header>

      <main className="anim-page mx-auto w-full max-w-3xl pt-10">
        <Link to={voltarPara} className="link-action mb-6 inline-flex items-center gap-2 text-sm">
          <ArrowLeft className="h-4 w-4" />
          {t('comum.voltar')}
        </Link>
        <div className="mb-8">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="font-display text-3xl font-bold leading-tight text-primary md:text-4xl">{title}</h1>
        </div>
        {children}
      </main>
    </div>
  );
}
