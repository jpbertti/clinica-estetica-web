import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Package,
  Star,
  User,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { appointmentsRepo } from '@/repositories/appointments';
import { promotionsRepo } from '@/repositories/promotions';
import type { AppointmentModel, EvaluationModel, PromotionModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { BackButton } from '@/components/common/BackButton';
import { ClienteTopBar } from '@/components/common/ClienteTopBar';
import { useT, useI18n, type Lang } from '@/i18n';

const EMPTY_APPTS: AppointmentModel[] = [];
const EMPTY_PROMOS: PromotionModel[] = [];

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

function dateGroupLabel(date: Date, t: (k: string) => string, lang: Lang): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const checkDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(date).toUpperCase();
  if (checkDate.getTime() === today.getTime()) {
    return `${t('cli.today').toUpperCase()}, ${weekday}`;
  }
  if (checkDate.getTime() === tomorrow.getTime()) {
    return `${t('cli.tomorrow').toUpperCase()}, ${weekday}`;
  }
  const dayMonth = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(date).toUpperCase();
  return `${dayMonth}, ${weekday}`;
}

function groupByDate(items: AppointmentModel[], t: (k: string) => string, lang: Lang) {
  const groups: Map<string, AppointmentModel[]> = new Map();
  items.forEach((a) => {
    const key = dateGroupLabel(new Date(a.dataHora), t, lang);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
  });
  return Array.from(groups.entries()).map(([label, items]) => ({ label, items }));
}

type Tab = 'proximos' | 'historico';

export default function AgendaPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { userId, isAdmin, isProfissional } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const [tab, setTab] = useState<Tab>('proximos');
  const [evaluationModal, setEvaluationModal] = useState<EvaluationModel | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);
  const [currentOffer, setCurrentOffer] = useState(0);

  const isStaff = isAdmin() || isProfissional();

  const { data: agendaData, isLoading: loading, refetch } = useQuery({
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
  const reload = async () => { await refetch(); };

  const { data: promocoes = EMPTY_PROMOS } = useQuery({
    queryKey: ['cliente', 'promocoes', clinicaId],
    enabled: !!clinicaId,
    queryFn: () => promotionsRepo.listActive(clinicaId as string),
  });

  // Recarrega ao voltar o foco/visibilidade da página — assim, depois de avaliar
  // um atendimento e voltar, o card reflete "Atendimento avaliado" sem F5.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Auto-rotaciona o carrossel de promoções a cada 5s.
  useEffect(() => {
    if (promocoes.length <= 1) return;
    const t = window.setInterval(
      () => setCurrentOffer((c) => (c + 1) % promocoes.length),
      5000
    );
    return () => window.clearInterval(t);
  }, [promocoes.length]);

  const updateStatus = async (id: string, status: 'concluido' | 'ausente') => {
    setUpdating(id);
    try {
      await appointmentsRepo.updateStatus(id, status as any);
      await reload();
    } catch (e) {
      // ignore
    } finally {
      setUpdating(null);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groupsUpcoming = useMemo(() => groupByDate(upcoming, t, lang), [upcoming, lang]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groupsHistory = useMemo(() => groupByDate(history, t, lang), [history, lang]);

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Cabeçalho do cliente (igual ao da home logada) */}
        <ClienteTopBar className="px-4 pt-6 md:px-6 lg:px-8" />

        {/* Header */}
        <header className="mt-6 px-4 md:px-6 lg:px-8">
          <div className="relative flex items-center">
            <BackButton onClick={() => navigate('/inicio')} />
            <h1
              className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold leading-tight md:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.agenda.title')}
            </h1>
          </div>
          <div className="mt-4 border-t" style={{ borderColor: `${COLOR_ACCENT}33` }} />
        </header>

        {/* Tabs */}
        <div className="mt-6 flex justify-center gap-8 px-4 md:px-6">
          <TabItem
            label={t('cli.agenda.upcoming')}
            selected={tab === 'proximos'}
            onClick={() => setTab('proximos')}
          />
          <TabItem
            label={t('cli.agenda.history')}
            selected={tab === 'historico'}
            onClick={() => setTab('historico')}
          />
        </div>

        {/* Content */}
        <div className="mt-8 px-4 pb-10 md:px-6 lg:px-8">
          {loading ? (
            <div className="flex justify-center py-12">
              <div
                className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }}
              />
            </div>
          ) : tab === 'proximos' ? (
            groupsUpcoming.length === 0 ? (
              <EmptyText text={t('cli.agenda.emptyUpcoming')} />
            ) : (
              <GroupsList
                groups={groupsUpcoming}
                isStaff={isStaff}
                updating={updating}
                onTap={(a) => navigate('/detalhes-agendamento', { state: { appointment: a } })}
                onUpdateStatus={updateStatus}
                onShowEvaluation={setEvaluationModal}
              />
            )
          ) : groupsHistory.length === 0 ? (
            <EmptyText text={t('cli.agenda.emptyHistory')} />
          ) : (
            <GroupsList
              groups={groupsHistory}
              isStaff={isStaff}
              updating={updating}
              onTap={(a) => navigate('/detalhes-agendamento', { state: { appointment: a } })}
              onUpdateStatus={updateStatus}
              onShowEvaluation={setEvaluationModal}
            />
          )}

          {/* Promoção Especial (banners de promoção da clínica) */}
          {promocoes.length > 0 && (
            <div className="mt-12">
              <h3
                className="mb-4 font-display text-xl font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                {t('cli.agenda.specialOffer')}
              </h3>
              <PromoCarousel
                promos={promocoes}
                current={currentOffer}
                onChange={setCurrentOffer}
                onSelect={(p) => {
                  if (p.servicoId && p.servico) {
                    navigate(`${prefix}/servico-detalhes`, { state: { service: p.servico } });
                  } else if (p.pacoteId && p.pacote) {
                    navigate(`${prefix}/pacote-detalhes`, { state: { pacote: p.pacote } });
                  }
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Evaluation modal */}
      {evaluationModal && (
        <EvaluationSummary
          evaluation={evaluationModal}
          onClose={() => setEvaluationModal(null)}
        />
      )}
    </div>
  );
}

/* =============== Sub-components =============== */

function TabItem({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button onClick={onClick} className="flex flex-col items-center">
      <span
        className="font-display text-lg font-extrabold md:text-xl"
        style={{
          color: selected ? COLOR_PRIMARY : `${COLOR_PRIMARY}66`,
          fontWeight: selected ? 800 : 600,
        }}
      >
        {label}
      </span>
      <div
        className="mt-2 h-[3px] w-20 rounded-full transition-all duration-200"
        style={{ backgroundColor: selected ? COLOR_ACCENT : 'transparent' }}
      />
    </button>
  );
}

function EmptyText({ text }: { text: string }) {
  return (
    <p
      className="py-12 text-center text-sm"
      style={{ color: `${COLOR_PRIMARY}80` }}
    >
      {text}
    </p>
  );
}

function GroupsList({
  groups,
  isStaff,
  updating,
  onTap,
  onUpdateStatus,
  onShowEvaluation,
}: {
  groups: { label: string; items: AppointmentModel[] }[];
  isStaff: boolean;
  updating: string | null;
  onTap: (a: AppointmentModel) => void;
  onUpdateStatus: (id: string, status: 'concluido' | 'ausente') => void;
  onShowEvaluation: (e: EvaluationModel) => void;
}) {
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <div key={g.label}>
          <p
            className="mb-4 text-xs font-extrabold uppercase tracking-[2px]"
            style={{ color: COLOR_ACCENT }}
          >
            {g.label}
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {g.items.map((a) => (
              <AppointmentCard
                key={a.id}
                appointment={a}
                isStaff={isStaff}
                updating={updating === a.id}
                onTap={() => onTap(a)}
                onUpdateStatus={(s) => onUpdateStatus(a.id, s)}
                onShowEvaluation={onShowEvaluation}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function AppointmentCard({
  appointment: a,
  isStaff,
  updating,
  onTap,
  onUpdateStatus,
  onShowEvaluation,
}: {
  appointment: AppointmentModel & { evaluation?: EvaluationModel | null };
  isStaff: boolean;
  updating: boolean;
  onTap: () => void;
  onUpdateStatus: (status: 'concluido' | 'ausente') => void;
  onShowEvaluation: (e: EvaluationModel) => void;
}) {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const dt = new Date(a.dataHora);
  const time = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  const duracao = a.servicoDuracao ?? 60;
  const dtEnd = new Date(dt.getTime() + duracao * 60000);
  const timeEnd = `${String(dtEnd.getHours()).padStart(2, '0')}:${String(dtEnd.getMinutes()).padStart(2, '0')}`;

  const status = (a.status ?? '').toLowerCase();
  const isCompleted = status === 'concluido';
  const isCancelled = status === 'cancelado' || status === 'ausente' || status === 'no_show';
  const isEvaluated = !!(a as any).evaluation;

  const statusInfo = getStatusInfo(status, t);
  const title = a.sessaoNumero
    ? `${a.servicoNome ?? t('common.servico')} - ${t('apd.session')} ${a.sessaoNumero}`
    : a.servicoNome ?? t('common.servico');

  return (
    <div
      onClick={onTap}
      className="cursor-pointer overflow-hidden rounded-[24px] bg-white p-5 transition hover:shadow-elev"
      style={{ boxShadow: '0 8px 20px rgba(0,0,0,0.04)' }}
    >
      {/* Status badges */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.8px]"
          style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}
        >
          <statusInfo.icon className="h-2.5 w-2.5" />
          {statusInfo.label}
        </span>
        {/* Pago online: pago sem vínculo a um caixa físico. */}
        {a.pago && !a.caixaId && (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.8px]"
            style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
          >
            <BadgeCheck className="h-2.5 w-2.5" />
            {t('apd.paid')}
          </span>
        )}
        {/* Sinal pago online (parcial). */}
        {!a.pago && a.pagamentoTipo === 'sinal' && (a.valorPago ?? 0) > 0 && (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.8px]"
            style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
          >
            <BadgeCheck className="h-2.5 w-2.5" />
            {t('apd.depositPaid')}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="mt-4 flex items-start gap-4">
        {/* Date box */}
        <div
          className="flex h-[52px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[12px]"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          <span className="text-[18px] font-extrabold leading-none text-white">
            {String(dt.getDate()).padStart(2, '0')}
          </span>
          <span className="mt-0.5 text-[10px] font-bold leading-none text-white/90">
            {new Intl.DateTimeFormat(lang, { month: 'short' }).format(dt).toUpperCase()}
          </span>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <h3
            className="font-display text-[17px] font-bold leading-tight md:text-lg"
            style={{ color: COLOR_PRIMARY }}
          >
            {title}
          </h3>
          {a.clinicaNome && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <Building2 className="h-3 w-3 shrink-0" style={{ color: COLOR_PRIMARY }} />
              <p
                className="truncate text-[12px] font-semibold"
                style={{ color: COLOR_PRIMARY }}
              >
                {a.clinicaNome}
              </p>
            </div>
          )}
          <div className="mt-1.5 flex items-center gap-1.5">
            <User className="h-3 w-3 shrink-0" style={{ color: COLOR_PRIMARY }} />
            <p
              className="truncate text-[12px] font-medium"
              style={{ color: `${COLOR_PRIMARY}99` }}
            >
              {a.profissionalNome ?? t('common.profissional')}
            </p>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <Clock className="h-3 w-3 shrink-0" style={{ color: COLOR_ACCENT }} />
            <p
              className="text-[12px] font-extrabold"
              style={{ color: COLOR_ACCENT, letterSpacing: '0.2px' }}
            >
              {time} - {timeEnd}
            </p>
          </div>
          {(a as any).pacoteNome && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <Package className="h-3 w-3 shrink-0" style={{ color: `${COLOR_PRIMARY}66` }} />
              <p
                className="truncate text-[11px] font-semibold italic"
                style={{ color: `${COLOR_PRIMARY}66` }}
              >
                {t('apd.planPrefix')}{(a as any).pacoteNome}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Action area */}
      <ActionArea
        a={a as any}
        isStaff={isStaff}
        isCompleted={isCompleted}
        isCancelled={isCancelled}
        isEvaluated={isEvaluated}
        status={status}
        updating={updating}
        onUpdateStatus={onUpdateStatus}
        onShowEvaluation={onShowEvaluation}
        onAgendarNovamente={() => navigate('/clinicas')}
      />
    </div>
  );
}

function ActionArea({
  a,
  isStaff,
  isCompleted,
  isCancelled,
  isEvaluated,
  status,
  updating,
  onUpdateStatus,
  onShowEvaluation,
  onAgendarNovamente,
}: {
  a: AppointmentModel & { evaluation?: EvaluationModel | null };
  isStaff: boolean;
  isCompleted: boolean;
  isCancelled: boolean;
  isEvaluated: boolean;
  status: string;
  updating: boolean;
  onUpdateStatus: (status: 'concluido' | 'ausente') => void;
  onShowEvaluation: (e: EvaluationModel) => void;
  onAgendarNovamente: () => void;
}) {
  const navigate = useNavigate();
  const t = useT();
  // Staff vendo agendamento confirmado: 2 botões
  if (status === 'confirmado' && isStaff) {
    return (
      <>
        <div className="mt-4 border-t" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />
        <div className="mt-3 flex gap-3">
          <button
            disabled={updating}
            onClick={(e) => {
              e.stopPropagation();
              onUpdateStatus('concluido');
            }}
            className="flex-1 rounded-[10px] px-3 py-1.5 text-[11px] font-bold disabled:opacity-50"
            style={{ backgroundColor: 'rgba(34,197,94,0.1)', color: '#16A34A', border: '1px solid rgba(34,197,94,0.5)' }}
          >
            {t('cli.agenda.attended')}
          </button>
          <button
            disabled={updating}
            onClick={(e) => {
              e.stopPropagation();
              onUpdateStatus('ausente');
            }}
            className="flex-1 rounded-[10px] px-3 py-1.5 text-[11px] font-bold disabled:opacity-50"
            style={{ backgroundColor: 'rgba(37,99,235,0.1)', color: '#2563EB', border: '1px solid rgba(37,99,235,0.5)' }}
          >
            {t('cli.agenda.missed')}
          </button>
        </div>
      </>
    );
  }

  // Cancelado/ausente: "Agendar novamente"
  if (isCancelled) {
    return (
      <>
        <div className="mt-4 border-t" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAgendarNovamente();
          }}
          className="mt-3 inline-block text-[12px] font-extrabold underline"
          style={{ color: COLOR_ACCENT }}
        >
          {t('cli.agenda.bookAgain')}
        </button>
      </>
    );
  }

  // Concluído + cliente: "Avaliar" ou "Atendimento avaliado (editar)"
  if (isCompleted && !isStaff) {
    // Edição liberada por 7 dias a partir da data da avaliação.
    const canEdit = (() => {
      const iso = a.evaluation?.criadoEm;
      if (!iso) return false;
      const dias = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
      return dias <= 7;
    })();
    return (
      <>
        <div className="mt-4 border-t" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (isEvaluated && a.evaluation) {
              if (canEdit) {
                // Reabre a avaliação para edição (mesmo fluxo do detalhe).
                navigate(`/avaliar-atendimento?id=${a.id}`, {
                  state: { appointment: a, initialEvaluation: a.evaluation },
                });
              } else {
                onShowEvaluation(a.evaluation);
              }
            } else {
              // Navega via SPA passando o agendamento no state; o ?id= garante
              // que a página recarregue corretamente em F5/link direto.
              navigate(`/avaliar-atendimento?id=${a.id}`, {
                state: { appointment: a },
              });
            }
          }}
          className="mt-3 inline-flex items-center gap-1.5"
        >
          <Star
            className={cn('h-3.5 w-3.5', isEvaluated ? 'fill-current' : '')}
            style={{ color: COLOR_ACCENT }}
          />
          <span
            className="text-[12px] font-extrabold"
            style={{ color: isEvaluated ? COLOR_ACCENT : COLOR_PRIMARY }}
          >
            {isEvaluated
              ? canEdit
                ? t('apd.ratedEdit')
                : t('apd.rated')
              : t('apd.rate')}
          </span>
        </button>
      </>
    );
  }

  // Padrão (ativo, cliente): "Ver detalhes →"
  if (!isCompleted && !isStaff) {
    return (
      <>
        <div className="mt-4 border-t" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />
        <div className="mt-3 flex items-center gap-1">
          <span className="text-[12px] font-extrabold" style={{ color: COLOR_PRIMARY }}>
            {t('cli.agenda.viewDetails')}
          </span>
          <ArrowRight className="h-3.5 w-3.5" style={{ color: COLOR_PRIMARY }} />
        </div>
      </>
    );
  }

  return null;
}

function getStatusInfo(status: string, t: (k: string) => string) {
  switch (status) {
    case 'concluido':
      return {
        bg: `${COLOR_PRIMARY}1A`,
        color: COLOR_PRIMARY,
        icon: CheckCircle2,
        label: t('apd.statusFinished'),
      };
    case 'confirmado':
      return {
        bg: `${COLOR_PRIMARY}1A`,
        color: COLOR_PRIMARY,
        icon: CheckCircle2,
        label: t('status.confirmado'),
      };
    case 'pendente':
      return {
        bg: `${COLOR_ACCENT}1A`,
        color: COLOR_ACCENT,
        icon: Clock,
        label: t('cli.agenda.waiting'),
      };
    case 'cancelado':
      return {
        bg: 'rgba(239,68,68,0.1)',
        color: '#991B1B',
        icon: XCircle,
        label: t('status.cancelado'),
      };
    case 'ausente':
    case 'no_show':
      return {
        bg: 'rgba(37,99,235,0.1)',
        color: '#1E40AF',
        icon: UserX,
        label: t('cli.agenda.noShow'),
      };
    default:
      return {
        bg: `${COLOR_PRIMARY}1A`,
        color: COLOR_PRIMARY,
        icon: CheckCircle2,
        label: (status ?? 'STATUS').toUpperCase(),
      };
  }
}

function PromoCarousel({
  promos,
  current,
  onChange,
  onSelect,
}: {
  promos: PromotionModel[];
  current: number;
  onChange: (i: number) => void;
  onSelect: (p: PromotionModel) => void;
}) {
  const t = useT();
  const item = promos[current];
  if (!item) return null;
  return (
    <div className="relative">
      <button
        onClick={() => onSelect(item)}
        className="relative block h-[200px] w-full overflow-hidden rounded-[30px] shadow-card transition-all hover:shadow-elev active:scale-[.99] md:h-[260px]"
        style={{
          backgroundImage: `linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.35)), url('${item.imagemUrl ?? ''}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="absolute inset-0 flex flex-col items-start justify-end p-6 md:p-8">
          <span
            className="rounded-[10px] px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-white"
            style={{ backgroundColor: COLOR_ACCENT }}
          >
            {t('cli.agenda.limitedOffer')}
          </span>
          <h3 className="mt-3 font-display text-2xl font-bold text-white md:text-3xl">
            {item.titulo}
          </h3>
          {item.subtitulo && (
            <p className="mt-1 text-sm text-white/90 md:text-base">{item.subtitulo}</p>
          )}
        </div>
      </button>

      {promos.length > 1 && (
        <>
          <button
            onClick={() => onChange((current - 1 + promos.length) % promos.length)}
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2 shadow hover:bg-white"
            aria-label={t('cli.agenda.prev')}
          >
            <ChevronLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <button
            onClick={() => onChange((current + 1) % promos.length)}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2 shadow hover:bg-white"
            aria-label={t('cli.agenda.next')}
          >
            <ChevronRight className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5">
            {promos.map((_, i) => (
              <button
                key={i}
                onClick={() => onChange(i)}
                aria-label={`${t('cli.agenda.slide')} ${i + 1}`}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  i === current ? 'w-6 bg-white' : 'w-1.5 bg-white/60'
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EvaluationSummary({
  evaluation,
  onClose,
}: {
  evaluation: EvaluationModel;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 md:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-[30px] p-6 md:rounded-[24px]"
        style={{ backgroundColor: COLOR_BG }}
      >
        <div className="mx-auto h-1 w-10 rounded-full" style={{ backgroundColor: `${COLOR_PRIMARY}1A` }} />
        <div className="mt-6 flex items-center justify-between">
          <h2
            className="font-display text-xl font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.agenda.yourReview')}
          </h2>
          <button onClick={onClose}>
            <X className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
        </div>

        <div className="mt-3 flex gap-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className="h-5 w-5"
              style={{
                color: i < evaluation.nota ? COLOR_ACCENT : `${COLOR_ACCENT}33`,
                fill: i < evaluation.nota ? COLOR_ACCENT : 'transparent',
              }}
            />
          ))}
        </div>

        <p
          className="mt-6 text-[10px] font-bold uppercase tracking-[1.2px]"
          style={{ color: `${COLOR_PRIMARY}80` }}
        >
          {t('cli.agenda.comment')}
        </p>
        <div
          className="mt-2 rounded-[15px] bg-white p-4"
          style={{ border: `1px solid ${COLOR_ACCENT}1A` }}
        >
          <p
            className="text-sm italic leading-relaxed"
            style={{ color: `${COLOR_PRIMARY}CC` }}
          >
            {evaluation.comentario ?? t('cli.agenda.noWrittenComment')}
          </p>
        </div>

        {evaluation.fotos && evaluation.fotos.length > 0 && (
          <>
            <p
              className="mt-6 text-[10px] font-bold uppercase tracking-[1.2px]"
              style={{ color: `${COLOR_PRIMARY}80` }}
            >
              {t('cli.agenda.sharedPhotos')}
            </p>
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {evaluation.fotos.map((url, i) => (
                <img
                  key={i}
                  src={url}
                  alt=""
                  className="h-20 w-20 shrink-0 rounded-lg object-cover"
                />
              ))}
            </div>
          </>
        )}

        <button
          onClick={onClose}
          className="mt-8 w-full rounded-[15px] py-3.5 text-[12px] font-bold uppercase tracking-[1px] text-white"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          {t('common.fechar')}
        </button>
      </div>
    </div>
  );
}
