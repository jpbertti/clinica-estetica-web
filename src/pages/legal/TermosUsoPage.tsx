import { Link } from 'react-router-dom';
import { CONSENT_VERSION } from '@/features/lgpd/consent';
import { PaginaDocumento } from '@/components/common/PaginaDocumento';
import { useT } from '@/i18n';

export default function TermosUsoPage() {
  const t = useT();
  return (
    <PaginaDocumento eyebrow={t('legal.eyebrow')} title={t('legal.termsTitle')}>
        <p className="mb-6 text-sm text-ink-muted">{t('legal.versionPrefix')}{CONSENT_VERSION}</p>

        <article className="space-y-6 text-base leading-relaxed text-ink">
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
      </PaginaDocumento>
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
