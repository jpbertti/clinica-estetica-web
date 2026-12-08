import { Link } from 'react-router-dom';
import { CONSENT_VERSION } from '@/features/lgpd/consent';
import { EMPRESA } from '@/config/empresa';
import { PaginaDocumento } from '@/components/common/PaginaDocumento';
import { useT } from '@/i18n';

export default function PoliticaPrivacidadePage() {
  const t = useT();
  return (
    <PaginaDocumento eyebrow={t('legal.eyebrow')} title={t('legal.privacyTitle')}>
        <p className="mb-6 text-sm text-ink-muted">{t('legal.versionPrefix')}{CONSENT_VERSION}</p>

        <article className="space-y-6 text-base leading-relaxed text-ink">
          <p>
            {t('legal.priv.introA')}
            <strong>{t('legal.priv.introLei')}</strong>
            {t('legal.priv.introB')}
            <strong>{t('legal.priv.introController')}</strong>
            {t('legal.priv.introC')}
            <strong>{t('legal.priv.introOperator')}</strong>
            {t('legal.priv.introD')}
          </p>

          <Section title={t('legal.priv.s1t')}>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>{t('legal.priv.s1l1Label')}</strong>{t('legal.priv.s1l1')}</li>
              <li><strong>{t('legal.priv.s1l2Label')}</strong>{t('legal.priv.s1l2')}</li>
              <li><strong>{t('legal.priv.s1l3Label')}</strong>{t('legal.priv.s1l3')}</li>
              <li><strong>{t('legal.priv.s1l4Label')}</strong>{t('legal.priv.s1l4')}</li>
            </ul>
          </Section>

          <Section title={t('legal.priv.s2t')}>{t('legal.priv.s2b')}</Section>
          <Section title={t('legal.priv.s3t')}>{t('legal.priv.s3b')}</Section>
          <Section title={t('legal.priv.s4t')}>{t('legal.priv.s4b')}</Section>
          <Section title={t('legal.priv.s5t')}>{t('legal.priv.s5b')}</Section>
          <Section title={t('legal.priv.s6t')}>
            <p>{t('legal.priv.s6b')}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>{t('legal.priv.s6l1')}</li>
              <li>{t('legal.priv.s6l2')}</li>
              <li>{t('legal.priv.s6l3')}</li>
              <li>{t('legal.priv.s6l4')}</li>
              <li>{t('legal.priv.s6l5')}</li>
              <li>{t('legal.priv.s6l6')}</li>
              <li>{t('legal.priv.s6l7')}</li>
            </ul>
            <p className="mt-2">{t('legal.priv.s6seg')}</p>
          </Section>
          <Section title={t('legal.priv.s7t')}>{t('legal.priv.s7b')}</Section>
          <Section title={t('legal.priv.s8t')}>
            {EMPRESA.dpoEmail
              ? t('legal.priv.s8bDpo', { nome: EMPRESA.dpoNome || t('legal.priv.dpoSemNome'), email: EMPRESA.dpoEmail })
              : t('legal.priv.s8b')}
          </Section>
          <Section title={t('legal.priv.s9t')}>{t('legal.priv.s9b')}</Section>

          <p className="text-sm text-ink-muted">
            {t('legal.priv.footerA')}
            <Link to="/termos" className="font-semibold text-primary hover:underline">{t('legal.termsTitle')}</Link>
            {t('legal.priv.footerB')}{' '}
            {t('legal.priv.footerClinics')}
            <Link to="/termos-clinica" className="font-semibold text-primary hover:underline">{t('cadastroClinica.acceptClinicTerms')}</Link>
            {t('legal.priv.footerClinicsMid')}
            <Link to="/dpa" className="font-semibold text-primary hover:underline">{t('cadastroClinica.acceptDpa')}</Link>
            .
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
