import { Link } from 'react-router-dom';
import { ChevronLeft, FileText } from 'lucide-react';
import { CONSENT_VERSION } from '@/features/lgpd/consent';
import { useT } from '@/i18n';

export default function TermosUsoPage() {
  const t = useT();
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-divider bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link to="/login" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" /> {t('common.voltar')}
          </Link>
          <span className="ml-auto inline-flex items-center gap-2 text-primary">
            <FileText className="h-5 w-5" />
            <span className="font-display text-lg font-bold">{t('legal.termsTitle')}</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <p className="mb-6 text-sm text-ink-muted">{t('legal.versionPrefix')}{CONSENT_VERSION}</p>

        <article className="space-y-6 text-[15px] leading-relaxed text-ink">
          <p>
            {t('legal.terms.introA')}
            <Link to="/privacidade" className="font-semibold text-primary hover:underline">{t('legal.privacyTitle')}</Link>
            {t('legal.terms.introB')}
          </p>

          <Section title={t('legal.terms.s1t')}>{t('legal.terms.s1b')}</Section>
          <Section title={t('legal.terms.s2t')}>{t('legal.terms.s2b')}</Section>
          <Section title={t('legal.terms.s3t')}>{t('legal.terms.s3b')}</Section>
          <Section title={t('legal.terms.s4t')}>{t('legal.terms.s4b')}</Section>
          <Section title={t('legal.terms.s5t')}>{t('legal.terms.s5b')}</Section>
          <Section title={t('legal.terms.s6t')}>{t('legal.terms.s6b')}</Section>
          <Section title={t('legal.terms.s7t')}>{t('legal.terms.s7b')}</Section>
          <Section title={t('legal.terms.s8t')}>{t('legal.terms.s8b')}</Section>

          <p className="text-sm text-ink-muted">
            {t('legal.terms.footerA')}
            <Link to="/privacidade" className="font-semibold text-primary hover:underline">{t('legal.privacyTitle')}</Link>
            {t('legal.terms.footerB')}
          </p>
        </article>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-display text-lg font-bold text-primary">{title}</h2>
      <div className="text-ink">{children}</div>
    </section>
  );
}
