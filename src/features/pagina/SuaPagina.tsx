import { Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ExternalLink, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { consultaPrimeirosPassos } from '@/features/painel/consultas';
import type { OnboardingStatus } from '@/repositories/onboarding';
import { useAuth } from '@/stores/auth';
import { copiarTexto } from '@/lib/copiar';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { linkDaPagina, oQueFalta, type Falta } from './pagina';

const QrDaPagina = lazy(() => import('./QrDaPagina'));
const Correto = iconeSistema('correto');
const Informacoes = iconeSistema('informacoes');
const CopiarLink = iconeSistema('copiar-link');

const telaDeVincular = (s: OnboardingStatus) =>
  s.ligarA ? `/admin/profissionais/vincular/${s.ligarA}` : '/admin/profissionais';

/**
 * Cartão "Sua página" (T-50 e T-04): o link que a clínica divulga, com copiar,
 * WhatsApp e QR code, e se a página já recebe reservas ou o que falta para isso.
 */
export function SuaPagina({ clinicaId, className }: { clinicaId: string; className?: string }) {
  const t = useT();
  const navigate = useNavigate();
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === clinicaId));
  const { data: status } = useQuery({ ...consultaPrimeirosPassos(clinicaId), ...DE_APOIO });
  const [qrAberto, setQrAberto] = useState(false);
  if (!clinica?.slug) return null;

  const link = linkDaPagina(window.location.origin, clinica.slug);
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(t('suaPagina.whatsTexto', { clinica: clinica.nome, link }))}`;

  const falta = status ? oQueFalta(status) : [];
  const telas: Record<Falta, string> = {
    servico: '/admin/servicos/novo',
    equipe: '/admin/profissionais/novo',
    ligar: status ? telaDeVincular(status) : '',
    horario: '/admin/horarios',
  };
  const situacao = !status
    ? null
    : !status.ativa
      ? t('suaPagina.foraDoAr')
      : status.pronta
        ? t('suaPagina.pronta')
        : t('suaPagina.falta', { itens: falta.map((f) => t(`suaPagina.falta.${f}`)).join(', ') });
  const semProfissional = status?.pronta ? status.servicosSemProfissional : 0;

  return (
    <section className={className}>
      <p className="eyebrow">{t('suaPagina.eyebrow')}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('suaPagina.titulo')}</h2>
      <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
        {situacao && (
          <div className="flex items-start gap-3">
            <span className="shrink-0 text-primary [&>svg]:h-6 [&>svg]:w-6" aria-hidden>
              {status?.pronta ? <Correto /> : <Informacoes />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm', status?.pronta ? 'font-semibold text-primary' : 'text-ink')}>{situacao}</p>
              {semProfissional > 0 && (
                <button type="button" onClick={() => navigate(status ? telaDeVincular(status) : '')} className="link-action mt-1 text-left text-sm">
                  {t(semProfissional === 1 ? 'suaPagina.semProfUm' : 'suaPagina.semProfN', { n: semProfissional })}
                </button>
              )}
            </div>
          </div>
        )}
        {status?.ativa && falta.length > 0 && (
          <Button onClick={() => navigate(telas[falta[0]])}>{t(`suaPagina.acao.${falta[0]}`)}</Button>
        )}

        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-10 items-center gap-2 rounded-xl border border-divider px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-bg"
          aria-label={t('suaPagina.abrir')}
        >
          <span className="min-w-0 flex-1 break-all">{link.replace(/^https?:\/\//, '')}</span>
          <ExternalLink className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
        </a>
        <div className="grid grid-cols-3 gap-2">
          <Acao icone={<CopiarLink />} texto={t('comum.copiar')} onClick={() => void copiarTexto(link, t('suaPagina.copiado'))} />
          <Acao icone={<WhatsAppIcon />} texto="WhatsApp" onClick={() => window.open(whatsapp, '_blank', 'noopener,noreferrer')} />
          <Acao icone={<QrCode />} texto={t('suaPagina.qr')} onClick={() => setQrAberto(true)} />
        </div>
      </div>
      {qrAberto && (
        <Suspense fallback={null}>
          <QrDaPagina link={link} slug={clinica.slug} clinica={clinica.nome} onClose={() => setQrAberto(false)} />
        </Suspense>
      )}
    </section>
  );
}

function Acao({ icone, texto, onClick }: { icone: React.ReactNode; texto: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-divider p-2 text-xs font-semibold text-primary transition-colors hover:bg-bg [&>svg]:h-5 [&>svg]:w-5"
    >
      {icone}
      {texto}
    </button>
  );
}
