// Meus agendamentos da cliente. Molde da agenda do admin (DESIGN.md › Agenda):
// abas Próximos · Histórico, cada dia com sobretítulo + data em Playfair e os
// atendimentos do dia numa lista de cartão único, horário em .num à esquerda.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import {
  BadgeCheck,
  Building2,
  ChevronLeft,
  ChevronRight,
  Package,
  Star,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { promotionsRepo } from '@/repositories/promotions';
import type { AppointmentModel, EvaluationModel, PromotionModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { useT, useI18n, type Lang } from '@/i18n';
import { Loading } from '@/components/common/Loading';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/ui/Tabs';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { COLOR_INK } from '@/theme/tokens';
import { CLASSES_TOM, tomStatusAgendamento } from '@/utils/statusAgendamento';
import { diaMes, horaMin } from '@/utils/format';
import { confirmarFalta } from '@/features/agenda/confirmacoes';
import { seloAgendamento } from '@/utils/seloPagamento';
import { humanizeError } from '@/lib/errors';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { confirmacaoRepo } from '@/repositories/confirmacao';
import { podeConfirmarPresenca } from '@/features/confirmacao/confirmacao';
import { ehDiaFuturo } from '@/features/agenda/diaFuturo';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

const VazioAgenda = iconeSistema('vazio-agenda');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const Clinica = iconeSistema('clinicas', { tamanho: 'linha' });
const Profissional = iconeSistema('profissional', { tamanho: 'linha' });

const EMPTY_APPTS: AppointmentModel[] = [];
const EMPTY_PROMOS: PromotionModel[] = [];

type Appt = AppointmentModel & { evaluation?: EvaluationModel | null };
type Tab = 'proximos' | 'historico';
type Grupo = { chave: string; sobretitulo: string; titulo: string; items: Appt[] };


/** Agrupa por dia: sobretítulo "Hoje · sábado" (ou só o dia da semana) e título "5 de dezembro". */
function agruparPorDia(items: Appt[], t: (k: string) => string, lang: Lang): Grupo[] {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const amanha = new Date(hoje);
  amanha.setDate(amanha.getDate() + 1);
  const grupos = new Map<string, Grupo>();
  for (const a of items) {
    const d = new Date(a.dataHora);
    const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const chave = dia.toISOString();
    if (!grupos.has(chave)) {
      const semana = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(d);
      const semanaCap = semana.charAt(0).toUpperCase() + semana.slice(1);
      const sobretitulo =
        dia.getTime() === hoje.getTime()
          ? `${t('appCliente.today')} · ${semana}`
          : dia.getTime() === amanha.getTime()
            ? `${t('appCliente.tomorrow')} · ${semana}`
            : semanaCap;
      const mesmoAno = d.getFullYear() === hoje.getFullYear();
      const titulo = new Intl.DateTimeFormat(lang, {
        day: 'numeric',
        month: 'long',
        ...(mesmoAno ? {} : { year: 'numeric' }),
      }).format(d);
      grupos.set(chave, { chave, sobretitulo, titulo, items: [] });
    }
    grupos.get(chave)!.items.push(a);
  }
  return Array.from(grupos.values());
}

/** Avaliação pode ser editada por 7 dias a partir da data em que foi feita. */
function podeEditarAvaliacao(a: Appt) {
  const iso = a.evaluation?.criadoEm;
  if (!iso) return false;
  return (Date.now() - new Date(iso).getTime()) / 86_400_000 <= 7;
}

export default function AgendaPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { userId, isAdmin, isProfissional } = useAuth();
  const [tab, setTab] = useState<Tab>('proximos');
  const [avaliacao, setAvaliacao] = useState<EvaluationModel | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);
  const [oferta, setOferta] = useState(0);

  const isStaff = isAdmin() || isProfissional();

  const { data: agendaData, isLoading: loading, refetch } = useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: ['cliente', 'agenda', userId],
    enabled: !!userId,
    queryFn: async () => {
      const uId = userId as string;
      const [up, hist] = await Promise.all([
        appointmentsRepo.getUpcoming(uId),
        appointmentsRepo.getPastForUser(uId),
      ]);
      return { upcoming: up, history: hist };
    },
  });
  const upcoming = agendaData?.upcoming ?? EMPTY_APPTS;
  const history = agendaData?.history ?? EMPTY_APPTS;

  // Promoções das clínicas da cliente: agendamento futuro, favoritas, já
  // atendidas e visitadas (nessa ordem). Erro aqui só esconde a seção.
  const { data: promocoes = EMPTY_PROMOS } = useQuery({
    ...DE_APOIO,
    queryKey: ['cliente', 'promocoes', userId],
    enabled: !!userId,
    queryFn: () => promotionsRepo.listParaCliente(),
  });

  // Recarrega ao voltar para a tela: depois de avaliar, a linha já mostra "Atendimento avaliado".
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refetch]);

  const updateStatus = async (a: AppointmentModel, status: 'concluido' | 'ausente') => {
    // Um toque errado marcava a falta e avisava a cliente (T-37).
    if (status === 'ausente' && !(await confirmarFalta(t, a))) return;
    const { id } = a;
    setUpdating(id);
    try {
      await appointmentsRepo.updateStatus(id, status);
      await refetch();
    } catch (e) {
      // A linha continua como estava; avisa o porquê.
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setUpdating(null);
    }
  };

  const confirmarPresenca = async (id: string) => {
    setUpdating(id);
    try {
      await confirmacaoRepo.confirmarPresenca(id);
      toast.success(t('presenca.confirmadaToast'));
      await refetch();
    } catch (e) {
      toast.error(humanizeError(e, t('presenca.erroConfirmar')));
    } finally {
      setUpdating(null);
    }
  };

  const gruposProximos = useMemo(() => agruparPorDia(upcoming, t, lang), [upcoming, t, lang]);
  const gruposHistorico = useMemo(() => agruparPorDia(history, t, lang), [history, t, lang]);
  const grupos = tab === 'proximos' ? gruposProximos : gruposHistorico;

  return (
    <div className="-mx-4 -mt-6 md:-mx-6 lg:-mx-8">
    <div className="mx-auto w-full max-w-6xl pb-10">
      <TopoFolhas voltar={() => navigate('/inicio')} titulo={t('appCliente.agenda.title')} />

      <div className="gutter pt-6">
      <Tabs<Tab>
        items={[
          { id: 'proximos', label: t('appCliente.agenda.upcoming') },
          { id: 'historico', label: t('appCliente.agenda.history') },
        ]}
        value={tab}
        onChange={setTab}
      />

      <div className="mt-8">
        {loading ? (
          <Loading />
        ) : grupos.length === 0 ? (
          <EmptyState
            icon={<VazioAgenda />}
            title={tab === 'proximos' ? t('appCliente.agenda.emptyUpcoming') : t('appCliente.agenda.emptyHistory')}
          />
        ) : (
          <div className="space-y-8">
            {grupos.map((g) => (
              <section key={g.chave}>
                <p className="eyebrow">{g.sobretitulo}</p>
                <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{g.titulo}</h2>
                {/* Um cartão por agendamento, com espaço entre eles. */}
                <ul className="mt-4 flex flex-col gap-3">
                  {g.items.map((a) => (
                    <LinhaAgendamento
                      key={a.id}
                      a={a}
                      isStaff={isStaff}
                      atendo={isStaff && a.profissionalId === userId}
                      updating={updating === a.id}
                      onAbrir={() => navigate('/detalhes-agendamento', { state: { appointment: a } })}
                      onStatus={(s) => updateStatus(a, s)}
                      onConfirmar={() => confirmarPresenca(a.id)}
                      onVerAvaliacao={setAvaliacao}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {promocoes.length > 0 && (
          <section className="mt-12">
            <p className="eyebrow">{t('appCliente.agenda.offerEyebrow')}</p>
            <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
              {promocoes.length > 1 ? t('appCliente.agenda.specialOffers') : t('appCliente.agenda.specialOffer')}
            </h2>
            <Carrossel
              promos={promocoes}
              atual={oferta}
              onChange={setOferta}
              onSelect={(p) => {
                // Abre na clínica da promoção (pode não ser a escolhida por último).
                const prefix = p.clinica?.slug ? `/c/${p.clinica.slug}` : '';
                if (p.servicoId && p.servico) {
                  navigate(`${prefix}/servico-detalhes`, { state: { service: p.servico } });
                } else if (p.pacoteId && p.pacote) {
                  navigate(`${prefix}/pacote-detalhes`, { state: { pacote: p.pacote } });
                }
              }}
            />
          </section>
        )}
      </div>

      <ResumoAvaliacao avaliacao={avaliacao} onClose={() => setAvaliacao(null)} />
      </div>
    </div>
    </div>
  );
}

/* =============== Linha do atendimento =============== */

function rotuloStatus(status: string, t: (k: string) => string) {
  if (status === 'pendente') return t('appCliente.agenda.waiting');
  if (status === 'concluido') return t('agendamentoDetalhe.statusFinished');
  if (status === 'ausente' || status === 'no_show') return t('appCliente.agenda.noShow');
  return t(`status.${status}`);
}

function Selo({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-semibold [&>svg]:h-3.5 [&>svg]:w-3.5', className)}>
      {children}
    </span>
  );
}

function LinhaAgendamento({
  a,
  isStaff,
  atendo,
  updating,
  onAbrir,
  onStatus,
  onConfirmar,
  onVerAvaliacao,
}: {
  a: Appt;
  isStaff: boolean;
  /** Quem está olhando é a profissional deste atendimento. */
  atendo: boolean;
  updating: boolean;
  onAbrir: () => void;
  onStatus: (s: 'concluido' | 'ausente') => void;
  onConfirmar: () => void;
  onVerAvaliacao: (e: EvaluationModel) => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const inicio = new Date(a.dataHora);
  const fim = new Date(inicio.getTime() + (a.servicoDuracao ?? 60) * 60_000);
  const status = (a.status ?? '').toLowerCase();
  const concluido = status === 'concluido';
  const cancelado = status === 'cancelado' || status === 'ausente' || status === 'no_show';
  const avaliado = !!a.evaluation;
  // Selo lido do registro do servidor (valor pago online), não do "pago" da tela.
  const selo = seloAgendamento(a);
  const titulo = a.sessaoNumero
    ? `${a.servicoNome ?? t('comum.servico')} · ${t('agendamentoDetalhe.session')} ${a.sessaoNumero}`
    : a.servicoNome ?? t('comum.servico');

  const avaliar = () => {
    if (avaliado && a.evaluation) {
      if (podeEditarAvaliacao(a)) {
        navigate(`/avaliar-atendimento?id=${a.id}`, { state: { appointment: a, initialEvaluation: a.evaluation } });
      } else {
        onVerAvaliacao(a.evaluation);
      }
    } else {
      navigate(`/avaliar-atendimento?id=${a.id}`, { state: { appointment: a } });
    }
  };

  let acao: React.ReactNode = null;
  // Só quem atendeu, e só a partir do dia (T-27).
  if (status === 'confirmado' && atendo && !ehDiaFuturo(a.dataHora)) {
    acao = (
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="flex-1" disabled={updating} onClick={() => onStatus('concluido')}>
          {t('appCliente.agenda.attended')}
        </Button>
        <Button size="sm" variant="outline" className="flex-1" disabled={updating} onClick={() => onStatus('ausente')}>
          {t('appCliente.agenda.missed')}
        </Button>
      </div>
    );
  } else if (!isStaff && podeConfirmarPresenca(a)) {
    acao = (
      <Button size="sm" variant="outline" leftIcon={<CalendarioConfirmado />} loading={updating} onClick={onConfirmar}>
        {t('presenca.confirmar')}
      </Button>
    );
  } else if (cancelado) {
    acao = (
      <button type="button" onClick={() => navigate('/clinicas')} className="link-action text-sm">
        {t('appCliente.agenda.bookAgain')}
      </button>
    );
  } else if (concluido && !isStaff) {
    acao = (
      <button type="button" onClick={avaliar} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary">
        <Star className={cn('h-4 w-4 text-accent-bright', avaliado && 'fill-current')} />
        {avaliado ? (podeEditarAvaliacao(a) ? t('agendamentoDetalhe.ratedEdit') : t('agendamentoDetalhe.rated')) : t('agendamentoDetalhe.rate')}
      </button>
    );
  }

  return (
    <li className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
      <button type="button" onClick={onAbrir} className="flex w-full items-stretch gap-4 px-4 py-4 text-left transition-colors hover:bg-bg">
        {/* Horário no meio da altura do cartão, do lado esquerdo (pedido do usuário, 24/12). */}
        <span className="flex w-12 shrink-0 flex-col items-center justify-center">
          <span className="num text-base font-semibold text-ink">{horaMin(inicio)}</span>
          <span className="num text-xs text-ink-muted">{horaMin(fim)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-snug text-primary">{titulo}</span>
          {a.clinicaNome && <LinhaInfo icone={<Clinica />} texto={a.clinicaNome} />}
          {a.profissionalNome && <LinhaInfo icone={<Profissional />} texto={a.profissionalNome} />}
          {a.pacoteNome && <LinhaInfo icone={<Package />} texto={a.pacoteNome} />}
          <span className="mt-2 flex flex-wrap gap-1.5">
            <Selo className={CLASSES_TOM[tomStatusAgendamento(status)]}>{rotuloStatus(status, t)}</Selo>
            {status === 'cancelado' && a.reembolsadoEm ? (
              <Selo className="bg-primary/10 text-primary">{t('agendamentoDetalhe.devolvidoEm', { data: diaMes(a.reembolsadoEm) })}</Selo>
            ) : (
              status === 'cancelado' && a.reembolsoPendente && (
                <Selo className="bg-soft-gold text-accent">{t('agendamentoDetalhe.devolucaoPendente')}</Selo>
              )
            )}
            {!cancelado && !concluido && a.presencaConfirmadaEm && (
              <Selo className="bg-primary/10 text-primary">{t('presenca.confirmada')}</Selo>
            )}
            {selo && !a.reembolsadoEm && (
              <Selo className={selo.tipo === 'parcial' ? 'bg-soft-gold text-accent' : 'bg-primary/10 text-primary'}>
                <BadgeCheck />
                {selo.tipo === 'online'
                  ? t('agendamentoDetalhe.paidOnline')
                  : selo.tipo === 'parcial'
                    ? t('agendamentoDetalhe.paidPartial', { pct: selo.pct })
                    : t('agendamentoDetalhe.paid')}
              </Selo>
            )}
          </span>
        </span>
        <ChevronRight className="mt-1 h-5 w-5 shrink-0 self-start text-ink-muted" aria-hidden />
      </button>
      {acao && <div className="-mt-2 pb-3 pl-20 pr-4">{acao}</div>}
    </li>
  );
}

/** Uma informação por linha no card (clínica, profissional, pacote), com o ícone dela. */
function LinhaInfo({ icone, texto }: { icone: React.ReactElement<{ className?: string }>; texto: string }) {
  return (
    <span className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
      <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{icone}</span>
      <span className="truncate">{texto}</span>
    </span>
  );
}

/* =============== Promoções =============== */

/** Tempo de cada banner na tela antes de passar para o próximo. */
export const TEMPO_BANNER_MS = 5000;

function prefereMenosMovimento() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Banners das promoções, um por vez. Embaixo: a barra mostra quantos são e em
 * qual está; os pontos levam direto a cada um; as setas passam. Gira sozinho
 * (pausa com o ponteiro ou o foco em cima, e não gira com "reduzir movimento");
 * no celular também passa arrastando para o lado.
 */
function Carrossel({
  promos,
  atual: atualBruto,
  onChange,
  onSelect,
}: {
  promos: PromotionModel[];
  atual: number;
  onChange: (i: number) => void;
  onSelect: (p: PromotionModel) => void;
}) {
  const t = useT();
  const total = promos.length;
  const atual = total ? atualBruto % total : 0;
  const item = promos[atual];
  const varios = total > 1;
  const [pausado, setPausado] = useState(false);
  const toqueX = useRef<number | null>(null);

  const ir = (i: number) => onChange((i + total) % total);

  // Gira sozinho; recomeça a contagem a cada troca (inclusive manual).
  useEffect(() => {
    if (!varios || pausado || prefereMenosMovimento()) return;
    const id = window.setTimeout(() => onChange((atual + 1) % total), TEMPO_BANNER_MS);
    return () => window.clearTimeout(id);
  }, [atual, total, varios, pausado, onChange]);

  if (!item) return null;
  return (
    <div
      role="region"
      aria-roledescription="carrossel"
      aria-label={t('appCliente.agenda.specialOffers')}
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPausado(false);
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        onTouchStart={(e) => {
          toqueX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const inicio = toqueX.current;
          toqueX.current = null;
          const fim = e.changedTouches[0]?.clientX;
          if (!varios || inicio == null || fim == null || Math.abs(fim - inicio) < 40) return;
          e.preventDefault();
          ir(fim < inicio ? atual + 1 : atual - 1);
        }}
        aria-label={varios ? `${item.titulo}, ${t('appCliente.agenda.offerCounter', { n: atual + 1, total })}` : undefined}
        className="relative block h-[200px] w-full overflow-hidden rounded-2xl shadow-card transition-shadow hover:shadow-elev md:h-[260px]"
        style={{
          backgroundImage: `linear-gradient(in oklch, ${COLOR_INK}59, ${COLOR_INK}59), url('${item.imagemUrl ?? ''}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {item.clinica && (
          <span className="absolute left-4 top-4 inline-flex max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-primary md:left-6 md:top-6">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">{item.clinica.nome}</span>
          </span>
        )}
        <span className="absolute inset-0 flex flex-col items-start justify-end p-6 text-left md:p-8">
          <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">
            {t('appCliente.agenda.limitedOffer')}
          </span>
          <span className="mt-3 font-display text-2xl font-bold text-white md:text-3xl">{item.titulo}</span>
          {item.subtitulo && <span className="mt-1 text-sm text-white/90 md:text-base">{item.subtitulo}</span>}
        </span>
      </button>

      {varios && (
        <div className="mt-4">
          {/* Barra: o trecho preenchido mostra em qual dos banners está. */}
          <div className="h-1 overflow-hidden rounded-full bg-primary/10" aria-hidden>
            <div
              data-testid="barra-promocoes"
              className="h-full rounded-full bg-accent transition-[width] duration-base"
              style={{ width: `${((atual + 1) / total) * 100}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-4">
            <div className="flex items-center">
              {promos.map((p, i) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => ir(i)}
                  aria-label={`${t('appCliente.agenda.slide')} ${i + 1}`}
                  aria-current={i === atual ? 'true' : undefined}
                  className="grid h-8 place-items-center px-1"
                >
                  <span
                    className={cn(
                      'block h-2 rounded-full transition-[width,background-color] duration-base',
                      i === atual ? 'w-6 bg-primary' : 'w-2 bg-primary/25',
                    )}
                  />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="num mr-1 text-sm text-ink-muted">
                {t('appCliente.agenda.offerCounter', { n: atual + 1, total })}
              </span>
              <button
                type="button"
                onClick={() => ir(atual - 1)}
                className="grid h-10 w-10 place-items-center rounded-full bg-bg-card text-primary shadow-card transition-colors hover:bg-bg"
                aria-label={t('appCliente.agenda.prev')}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => ir(atual + 1)}
                className="grid h-10 w-10 place-items-center rounded-full bg-bg-card text-primary shadow-card transition-colors hover:bg-bg"
                aria-label={t('appCliente.agenda.next')}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =============== Avaliação já feita (só leitura) =============== */

function ResumoAvaliacao({ avaliacao, onClose }: { avaliacao: EvaluationModel | null; onClose: () => void }) {
  const t = useT();
  return (
    <Modal
      open={!!avaliacao}
      onClose={onClose}
      title={t('appCliente.agenda.yourReview')}
      icon={<Star className="h-5 w-5" />}
      size="md"
      footer={
        <Button className="w-full" onClick={onClose}>
          {t('comum.fechar')}
        </Button>
      }
    >
      {avaliacao && (
        <div className="space-y-5">
          <div className="flex gap-1" aria-label={`${avaliacao.nota}/5`}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Star
                key={i}
                className={cn('h-5 w-5', i < avaliacao.nota ? 'fill-current text-accent-bright' : 'text-accent-bright/30')}
              />
            ))}
          </div>
          <div>
            <p className="meta-label">{t('appCliente.agenda.comment')}</p>
            <p className="mt-2 rounded-2xl bg-bg p-4 text-sm leading-relaxed text-ink">
              {avaliacao.comentario ?? t('appCliente.agenda.noWrittenComment')}
            </p>
          </div>
          {avaliacao.fotos && avaliacao.fotos.length > 0 && (
            <div>
              <p className="meta-label">{t('appCliente.agenda.sharedPhotos')}</p>
              <div className="no-scrollbar fade-x mt-2 flex gap-2 overflow-x-auto">
                {avaliacao.fotos.map((url, i) => (
                  <img loading="lazy" decoding="async" key={i} src={url} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
