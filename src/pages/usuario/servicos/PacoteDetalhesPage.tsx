import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarRange, SearchX } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Brilho = iconeSistema('brilho');
const Dinheiro = iconeSistema('dinheiro');
const Sessoes = iconeSistema('sessoes');
const Correto = iconeSistema('correto');
import { moeda, dataBR } from '@/utils/format';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useT, useI18n } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import type { EstadoServico } from '@/types/navegacao';

export default function PacoteDetalhesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const pacote = (useLocation().state as EstadoServico | null)?.pacote;

  if (!pacote) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<SearchX />}
        title={t('appCliente.pkgd.notFound')}
        description={t('naoEncontrado.svcDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }

  const promo = pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;
  const servicos = pacote.servicos ?? [];

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={t('appCliente.pkgd.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* O pacote: capa, nome e números num cartão só */}
          <section>
            <div className="overflow-hidden rounded-2xl shadow-card">
              {pacote.imagemUrl ? (
                <img
                  loading="eager"
                  decoding="async"
                  src={pacote.imagemUrl}
                  alt={pacote.titulo}
                  className="h-48 w-full object-cover md:h-64"
                />
              ) : (
                <div className="flex h-48 w-full items-center justify-center bg-accent/10 md:h-64">
                  <Brilho />
                </div>
              )}
            </div>

            <p className="eyebrow mt-6">{promo ? t('appCliente.svc.offer') : t('appCliente.pkgd.exclusive')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{pacote.titulo}</h2>

            <div className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <Linha
                icone={<Dinheiro />}
                label={t('appCliente.pkgd.totalInvestment')}
                valor={
                  <>
                    <span className="num text-primary">
                      {moeda(promo ? pacote.precoPromocional! : pacote.valorTotal)}
                    </span>
                    {promo && (
                      <span className="num ml-2 text-sm font-normal text-ink-muted line-through">
                        {moeda(pacote.valorTotal)}
                      </span>
                    )}
                  </>
                }
              />
              {promo && pacote.dataInicioPromocao && pacote.dataFimPromocao && (
                <Linha
                  icone={<CalendarRange />}
                  label={t('appCliente.svc.promoPeriod')}
                  valor={
                    <span className="num">
                      {dataBR(pacote.dataInicioPromocao, lang)}
                      {t('appCliente.svc.until')}
                      {dataBR(pacote.dataFimPromocao, lang)}
                    </span>
                  }
                />
              )}
              <Linha
                icone={<Sessoes />}
                label={t('appCliente.pkgd.totalSessions')}
                valor={
                  <>
                    <span className="num">{pacote.quantidadeSessoes}</span> {t('appCliente.pkgd.sessions')}
                  </>
                }
              />
            </div>
          </section>

          {/* Sobre */}
          <section>
            <p className="eyebrow">{t('appCliente.pkgd.aboutEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.pkgd.about')}</h2>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-ink-muted">
              {pacote.descricao ?? t('appCliente.pkgd.aboutDefault')}
            </p>
          </section>

          {/* O que está incluído */}
          {servicos.length > 0 && (
            <section>
              <p className="eyebrow">{t('appCliente.pkgd.includedEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.pkgd.included')}</h2>
              <ul className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {servicos.map((s) => (
                  <li key={s.servicoId} className="flex items-center gap-4 px-5 py-4">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent-bright">
                      <Correto />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg font-bold text-primary">
                        {s.nome ?? t('appCliente.pkgd.procedureSession')}
                      </p>
                      <p className="text-sm text-ink-muted">
                        <span className="num">{s.quantidade}</span> {t('appCliente.pkgd.sessions')}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <StickyActionBar stack>
        {/* Mesma largura da coluna do conteúdo. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
          <Button
            size="lg"
            className="w-full"
            onClick={() => navigate(`${prefix}/pacote-confirmacao`, { state: { pacote } })}
          >
            {t('appCliente.pkgd.choose')}
          </Button>
        </div>
      </StickyActionBar>
    </div>
  );
}

/** Linha do resumo: ícone redondo, rótulo e valor (tinta no dado). */
function Linha({ icone, label, valor }: { icone: React.ReactNode; label: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow-sm">{label}</p>
        <p className="text-base font-semibold text-ink">{valor}</p>
      </div>
    </div>
  );
}
