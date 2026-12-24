// Aba "Detalhes" da tela de serviços: sobre, comodidades, horários, endereço,
// pagamento, redes e contato da clínica.
import { Fragment, type ComponentType } from 'react';
import { cn } from '@/lib/cn';
import {
  Banknote,
  MapPin,
  Phone,
} from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useAppConfig } from '@/stores/appConfig';
import type { Comodidades, FormasPagamento, RedeSocial } from '@/stores/appConfig';
import type { HorarioClinicaRow } from '@/repositories/professionals';
import { COLOR_ERROR, COLOR_INK, COLOR_PRIMARY } from '@/theme/tokens';
import { useT, useI18n } from '@/i18n';
import { copiarTexto } from '@/lib/copiar';
import { PoliticaFaltasDaClinica } from '@/features/faltas/AvisosReserva';

const Copiar = iconeSistema('copiar');

const IconeWifi = iconeSistema('wifi');
const Carro = iconeSistema('carro');
const Acessibilidade = iconeSistema('acessibilidade');
const Crianca = iconeSistema('atendimento-crianca');

const Cartao = iconeSistema('cartao');
const Dinheiro = iconeSistema('dinheiro');
const IconeInstagram = iconeSistema('instagram');
const IconeFacebook = iconeSistema('facebook');
const IconeTiktok = iconeSistema('tiktok');
const IconeYoutube = iconeSistema('youtube');
const IconeLinkedin = iconeSistema('linkedin');

const COMODIDADE_META: Record<string, { labelKey: string; icon: ComponentType<{ className?: string }> }> = {
  wifi: { labelKey: 'Wi-Fi', icon: IconeWifi },
  estacionamento: { labelKey: 'detalhesClinica.parking', icon: Carro },
  acessibilidade: { labelKey: 'detalhesClinica.accessibility', icon: Acessibilidade },
  atendimento_crianca: { labelKey: 'detalhesClinica.childCare', icon: Crianca },
};

/**
 * Cada palavra numa peça que não quebra ("Wi-Fi" e "Estacionamento" ficam inteiros);
 * o espaço fica fora da peça, para a linha só poder quebrar entre palavras.
 */
function palavrasInteiras(texto: string) {
  return texto.split(' ').map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span className="whitespace-nowrap">{p}</span>
    </Fragment>
  ));
}

/**
 * Alinhamento de cada comodidade na linha (pedido do usuário, 24/12): a primeira
 * começa junto do título "Comodidades", a última termina junto da borda do cartão de
 * horários e as do meio ficam centradas no espaço entre elas. Abaixo de 360px (2 por
 * linha) a da esquerda encosta à esquerda e a da direita à direita.
 */
function alinhamentoComodidade(i: number, total: number) {
  const linha = i === 0 ? 'items-start text-left' : i === total - 1 ? 'items-end text-right' : 'items-center text-center';
  const pequena = i % 2 === 0 ? 'max-[359px]:items-start max-[359px]:text-left' : 'max-[359px]:items-end max-[359px]:text-right';
  return `${linha} ${pequena}`;
}

const PAGAMENTO_META: Record<string, { labelKey: string; icon: ComponentType<{ className?: string }> }> = {
  pix: { labelKey: 'appCliente.help.payPix', icon: PixIcon },
  debito: { labelKey: 'appCliente.svcs.payDebit', icon: Cartao },
  credito: { labelKey: 'appCliente.svcs.payCredit', icon: Cartao },
  dinheiro: { labelKey: 'formaPagamento.dinheiro', icon: Dinheiro },
};

const REDE_META: Record<string, { label: string; icon: ComponentType<{ className?: string }>; url: (h: string) => string }> = {
  instagram: { label: 'Instagram', icon: IconeInstagram, url: (h) => `https://instagram.com/${h}` },
  facebook: { label: 'Facebook', icon: IconeFacebook, url: (h) => `https://facebook.com/${h}` },
  tiktok: { label: 'TikTok', icon: IconeTiktok, url: (h) => `https://www.tiktok.com/@${h}` },
  youtube: { label: 'YouTube', icon: IconeYoutube, url: (h) => `https://www.youtube.com/@${h}` },
  linkedin: { label: 'LinkedIn', icon: IconeLinkedin, url: (h) => `https://www.linkedin.com/in/${h}` },
};

const DIAS_ORDEM = [1, 2, 3, 4, 5, 6, 0];

// Nome do dia da semana no idioma ativo (Dom=0). 2024-01-07 é um domingo.
function weekdayLabel(dia: number, lang: string): string {
  const d = new Date(2024, 0, 7 + dia);
  const s = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function DetalhesSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 font-display text-2xl font-bold md:text-3xl text-primary">
      {children}
    </h3>
  );
}

export function DetalhesTab({ clinicHours }: { clinicHours: Record<number, HorarioClinicaRow> }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const {
    sobre,
    comodidades,
    formasPagamento,
    redesSociais,
    whatsapp,
    telefoneFixo: telefone,
    endereco,
    nomeComercial,
    clinicaId,
    prazoCancelamentoHoras,
  } = useAppConfig();

  const onWhatsApp = () => {
    const raw = (whatsapp ?? '').replace(/\D/g, '');
    if (!raw) return toast.error(t('appCliente.svcs.noWhatsapp'));
    const phone = raw.startsWith('55') ? raw : `55${raw}`;
    const msg = `${t('appCliente.svcs.waMsgA')}${nomeComercial}.`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const onMap = () => {
    if (!endereco) return toast.error(t('appCliente.svcs.noAddress'));
    const q = encodeURIComponent(endereco);
    window.open(`https://www.google.com/maps/search/?api=1&query=${q}`, '_blank');
  };

  const onCopy = async (text: string) => {
    await copiarTexto(text, t('appCliente.svcs.copied'));
  };

  const comodidadesAtivas = (Object.keys(COMODIDADE_META) as (keyof Comodidades)[]).filter(
    (k) => comodidades?.[k]
  );
  const pagamentosAtivos = (Object.keys(PAGAMENTO_META) as (keyof FormasPagamento)[]).filter(
    (k) => formasPagamento?.[k]
  );
  const redes = (redesSociais ?? []).filter((r: RedeSocial) => r.handle && REDE_META[r.rede]);

  const hhmm = (t?: string | null) => (t ? String(t).slice(0, 5) : '');

  return (
    <div className="space-y-8 px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      {/* Sobre */}
      <section>
        <DetalhesSectionTitle>{t('detalhesClinica.about')}</DetalhesSectionTitle>
        <p className="text-sm leading-relaxed text-ink/80">
          {sobre?.trim() ? sobre : t('appCliente.svcs.noAbout')}
        </p>
      </section>

      {/* Comodidades */}
      {comodidadesAtivas.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('detalhesClinica.amenities')}</DetalhesSectionTitle>
          {/* Uma linha só, de ponta a ponta: sem fundo atrás do ícone e cada palavra inteira
              (nunca "Estacio-namento"); só abaixo de 360px ficam 2 por linha. */}
          <div
            data-testid="comodidades"
            className="flex justify-between gap-3 max-[359px]:grid max-[359px]:grid-cols-2 max-[359px]:gap-y-4"
          >
            {comodidadesAtivas.map((k, i) => {
              const meta = COMODIDADE_META[k];
              const Icon = meta.icon;
              const estacionamentoPago = k === 'estacionamento' && !!comodidades?.estacionamento_pago;
              return (
                <div key={k} className={cn('flex min-w-0 flex-col gap-2', alinhamentoComodidade(i, comodidadesAtivas.length))}>
                  <span className="relative inline-flex shrink-0">
                    <Icon />
                    {estacionamentoPago && (
                      <span
                        className="absolute -bottom-1 -right-2 flex h-4 w-4 items-center justify-center rounded-full text-white shadow-sm bg-accent"
                        title={t('appCliente.svcs.paidParking')}
                      >
                        <Banknote className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </span>
                  {/* Largura da palavra mais longa no celular (o espaço livre se divide igual
                      entre as comodidades); cada palavra inteira, sem quebrar no meio. */}
                  <span className="w-min text-xs font-semibold leading-tight text-primary sm:w-auto">
                    {palavrasInteiras(t(meta.labelKey))}
                    {estacionamentoPago && (
                      <span className="block text-xs font-normal text-accent">
                        {t('appCliente.pkg.paid')}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Horários de atendimento */}
      <section>
        <DetalhesSectionTitle>{t('appCliente.svcs.hours')}</DetalhesSectionTitle>
        <div className="overflow-hidden rounded-[16px] bg-bg-card shadow-card">
          {DIAS_ORDEM.map((dia) => {
            const row = clinicHours?.[dia];
            const aberto = row && !row.fechado;
            return (
              <div
                key={dia}
                className="flex items-center justify-between border-b px-4 py-3 last:border-b-0 border-accent/10"
              >
                <span className="text-sm font-semibold text-primary">
                  {weekdayLabel(dia, lang)}
                </span>
                <span
                  className="text-sm font-medium"
                  style={{ color: aberto ? COLOR_PRIMARY : COLOR_ERROR }}
                >
                  {aberto ? `${hhmm(row.hora_inicio)} - ${hhmm(row.hora_fim)}` : t('appCliente.help.closed')}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Endereço */}
      <section>
        <DetalhesSectionTitle>{t('appCliente.svcs.address')}</DetalhesSectionTitle>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
            <p className="text-sm font-medium" style={{ color: COLOR_INK }}>
              {endereco ?? t('appCliente.svcs.noAddress')}
            </p>
          </div>
          {endereco && (
            <button type="button"
              onClick={onMap}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 h-12 text-base font-semibold text-white sm:w-auto sm:shrink-0 bg-primary"
            >
              <MapPin className="h-4 w-4" />
              {t('appCliente.svcs.openMaps')}
            </button>
          )}
        </div>
      </section>

      {/* Formas de pagamento */}
      {pagamentosAtivos.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('appCliente.svcs.paymentMethods')}</DetalhesSectionTitle>
          <div className="flex flex-wrap gap-3">
            {pagamentosAtivos.map((k) => {
              const meta = PAGAMENTO_META[k];
              const Icon = meta.icon;
              return (
                <span
                  key={k}
                  className="inline-flex items-center gap-2 rounded-full bg-bg-card px-4 py-2 shadow-card text-primary border border-accent/20"
                >
                  <Icon className="h-4 w-4 text-accent-bright" />
                  <span className="text-sm font-semibold">{t(meta.labelKey)}</span>
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* Política de cancelamento e faltas (13.2) */}
      <PoliticaFaltasDaClinica
        clinicaId={clinicaId}
        prazoHoras={prazoCancelamentoHoras}
        titulo={<DetalhesSectionTitle>{t('faltas.cliente.politicaTitulo')}</DetalhesSectionTitle>}
      />

      {/* Redes sociais */}
      {redes.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('appCliente.svcs.socials')}</DetalhesSectionTitle>
          <div className="flex flex-wrap gap-3">
            {redes.map((r, i) => {
              const meta = REDE_META[r.rede];
              const Icon = meta.icon;
              return (
                <a
                  key={`${r.rede}-${i}`}
                  href={meta.url(r.handle)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-bg-card px-4 py-2 shadow-card transition hover:shadow-elev text-primary border border-accent/20"
                >
                  <Icon className="h-4 w-4 text-accent-bright" />
                  <span className="text-sm font-semibold">@{r.handle}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Contato */}
      {(whatsapp || telefone) && (
        <section>
          <DetalhesSectionTitle>{t('appCliente.svcs.contactUs')}</DetalhesSectionTitle>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {whatsapp && (
              <ContactItem
                icon={<WhatsAppIcon className="h-5 w-5 text-accent-bright" />}
                title="WhatsApp"
                value={whatsapp}
                action={{ label: t('appCliente.svcs.call'), onClick: onWhatsApp }}
              />
            )}
            {telefone && (
              <ContactItem
                icon={<Phone className="h-5 w-5 text-accent-bright" />}
                title={t('appCliente.svcs.landline')}
                value={telefone}
                action={{
                  label: t('appCliente.svcs.copy'),
                  icon: <Copiar />,
                  onClick: () => onCopy(telefone),
                }}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function ContactItem({
  icon,
  title,
  value,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  action: { label: string; onClick: () => void; icon?: React.ReactNode };
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-[15px] bg-bg-card p-4 border border-black/5"
    >
      <div className="h-6 w-6">{icon}</div>
      <div className="flex-1">
        <p className="text-xs font-semibold text-ink/40">{title}</p>
        <p className="text-sm font-semibold text-ink">{value}</p>
      </div>
      <button type="button"
        onClick={action.onClick}
        className="link-action inline-flex items-center gap-1 text-xs"
      >
        {action.icon}
        {action.label}
      </button>
    </div>
  );
}
