import { ArrowRight, CalendarCheck2, ChevronRight, Clock, Package, Sparkles } from 'lucide-react';
import type { PacoteTemplateModel, ServiceModel } from '@/types/models';
import { isServicePromo } from '@/types/models';
import { moeda, parseData } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';

export function TabItem({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'shrink-0 whitespace-nowrap border-b-2 py-4 font-display text-base transition-colors duration-fast',
        active ? 'border-primary font-bold text-primary' : 'border-transparent font-semibold text-ink-muted hover:text-primary',
      )}
    >
      {label}
    </button>
  );
}

export const ServiceCard = ({
  service,
  isVinculadoPromocao,
  highlighted,
  onClick,
  ref,
}: {
  service: ServiceModel;
  isVinculadoPromocao: boolean;
  highlighted?: boolean;
  onClick: () => void;
  ref?: React.RefObject<HTMLButtonElement>;
}) => {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const promo = isServicePromo(service);
  const showOferta = promo || isVinculadoPromocao;
  // Cartão baixo (DESIGN.md › Fluxo de reserva): o cartão inteiro abre os detalhes;
  // a reserva começa lá. Foto pequena, nome, categoria · duração e preço.
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={cn(
        'concentric press flex w-full items-center gap-4 rounded-2xl border bg-bg-card p-3 text-left shadow-card transition-shadow duration-fast hover:shadow-elev',
        highlighted ? 'border-accent ring-2 ring-accent/40' : 'border-transparent',
      )}
    >
      {service.imagemUrl ? (
        <img loading="lazy" decoding="async" src={service.imagemUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
      ) : (
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-accent/10">
          <Sparkles className="h-6 w-6 text-accent-bright" />
        </span>
      )}

      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span className="line-clamp-2 font-display text-base font-bold leading-tight text-primary">
            {service.nome}
          </span>
          {showOferta && (
            <span className="mt-0.5 shrink-0 rounded-md bg-accent px-1.5 py-0.5 text-xs font-semibold text-white">
              {t('appCliente.svc.offer')}
            </span>
          )}
        </span>
        <span className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
          {service.categoriaNome ?? t('appCliente.svcs.general')}
          <span aria-hidden>·</span>
          <Clock className="h-3 w-3" />
          {service.duracaoMinutos} min
        </span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
          {promo ? (
            <>
              <span className="num text-base font-bold text-primary">{moeda(service.precoPromocional!)}</span>
              <span className="num text-xs text-ink-muted line-through">{moeda(service.preco)}</span>
              {service.dataFimPromocao && (
                <span className="text-xs font-semibold text-accent">
                  {t('appCliente.svcs.offerValidUntil')}
                  {parseData(service.dataFimPromocao).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' })}
                </span>
              )}
            </>
          ) : (
            <span className="num text-base font-bold text-primary">{moeda(service.preco)}</span>
          )}
        </span>
      </span>

      <ChevronRight className="h-5 w-5 shrink-0 text-accent-bright" />
    </button>
  );
};

export function PackageCard({
  pacote,
  isVinculadoPromocao,
  onClick,
}: {
  pacote: PacoteTemplateModel;
  isVinculadoPromocao: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const promo =
    pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;
  const showOferta = promo || isVinculadoPromocao;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        // Só quando o foco está no próprio cartão (não nos botões de dentro).
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className="flex cursor-pointer gap-4 rounded-[15px] bg-bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-elev active:scale-[.99] shadow-card border border-accent/10"
    >
      <div className="relative h-[100px] w-[100px] shrink-0 overflow-hidden rounded-[12px]">
        {pacote.imagemUrl ? (
          <img loading="lazy" decoding="async" src={pacote.imagemUrl} alt={pacote.titulo} className="h-full w-full object-cover" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center bg-accent/5"
          >
            <Package className="h-8 w-8 text-accent-bright" />
          </div>
        )}
        {showOferta && (
          <span
            className="absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-xs font-semibold text-white bg-accent/90"
          >
            {t('appCliente.svc.offer')}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col">
        <h3
          className="font-display text-lg font-bold leading-tight text-primary"
        >
          {pacote.titulo}
        </h3>
        {pacote.descricao && (
          <p
            className="mt-1 text-xs leading-snug text-ink/60"
            style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            {pacote.descricao}
          </p>
        )}

        <div className="mt-2">
          <p className="text-xs font-semibold text-ink/40">{t('appCliente.svcs.packageValue')}</p>
          {promo ? (
            <>
              <p className="text-xs font-medium line-through text-ink/40">
                {moeda(pacote.valorTotal)}
              </p>
              <p className="num text-xl font-bold text-primary">
                {moeda(pacote.precoPromocional!)}
              </p>
              {pacote.dataFimPromocao && (
                <div className="mt-0.5 flex items-center gap-1">
                  <CalendarCheck2 className="h-3 w-3 text-accent-bright" />
                  <p className="text-xs font-semibold text-accent">
                    {t('appCliente.svcs.offerValidUntil')}{parseData(pacote.dataFimPromocao).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="num text-lg font-bold text-primary">
              {moeda(pacote.valorTotal)}
            </p>
          )}
        </div>

        <div className="mt-2">
          <span
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold bg-primary/5 text-primary"
          >
            <Sparkles className="h-3 w-3" />
            {pacote.quantidadeSessoes} {t('appCliente.pkgc.sessions')}
          </span>
        </div>

        <button type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="group/btn mt-3 flex w-full items-center justify-center gap-2 rounded-xl h-9 text-sm font-semibold text-white transition hover:opacity-95 active:scale-[.98] bg-primary"
        >
          {t('appCliente.svc.bookNow')}
          <ArrowRight className="h-3 w-3 transition-transform group-hover/btn:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
}
