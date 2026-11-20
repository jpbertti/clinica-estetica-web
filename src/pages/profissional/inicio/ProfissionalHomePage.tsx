import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  DollarSign,
  FileSignature,
  Hourglass,
  ShoppingBag,
  Star,
  Users,
  Wallet,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { reportsRepo } from '@/repositories/reports';
import { evaluationsRepo } from '@/repositories/evaluations';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { PendingAppointmentsCard } from '@/components/admin/PendingAppointmentsCard';
import { Avatar } from '@/components/common/Avatar';
import { currency } from '@/utils/format';
import { useT } from '@/i18n';
import type { AppointmentStatus } from '@/types/models';

const STATUS_KEY: Record<AppointmentStatus, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  cancelado: 'status.cancelado',
  concluido: 'status.concluido',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};

const STATUS_CLASS: Record<AppointmentStatus, string> = {
  pendente: 'bg-accent/15 text-accent',
  confirmado: 'bg-soft-green text-primary',
  cancelado: 'bg-status-error-light text-status-error',
  concluido: 'bg-primary/10 text-primary',
  no_show: 'bg-status-error-light text-status-error',
  ausente: 'bg-status-error-light text-status-error',
};

const pad = (n: number) => String(n).padStart(2, '0');
const fmtHora = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtDiaHora = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function ProfissionalHomePage() {
  const navigate = useNavigate();
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const hasPermissao = useAuth((s) => s.hasPermissao);

  const [listView, setListView] = useState<'hoje' | 'proximos' | null>(null);

  const { data: upcoming = [], isLoading: loading } = useQuery({
    queryKey: ['prof', 'upcoming', userId],
    queryFn: () => appointmentsRepo.getUpcoming(userId as string),
    enabled: !!userId,
  });

  // Comissão do mês corrente (totalRevenue do relatório financeiro já é a soma
  // da comissão do profissional no período).
  const monthRange = useMemo(() => {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
    };
  }, []);
  const { data: financeiro } = useQuery({
    queryKey: ['prof', 'home-comissao', clinicaAtivaId, userId, monthRange.start.getMonth()],
    queryFn: () => reportsRepo.getProfessionalFinancial(clinicaAtivaId as string, userId as string, monthRange),
    enabled: !!userId && !!clinicaAtivaId,
  });
  const comissaoMes = financeiro?.totalRevenue ?? 0;

  // Avaliações do profissional (média e total — todo o período).
  const { data: avaliacoes } = useQuery({
    queryKey: ['prof', 'home-avaliacoes', userId],
    queryFn: () => evaluationsRepo.listByProfessional(userId as string),
    enabled: !!userId,
  });
  const { mediaNota, totalAval } = useMemo(() => {
    const list = avaliacoes ?? [];
    if (list.length === 0) return { mediaNota: 0, totalAval: 0 };
    const soma = list.reduce((s, a) => s + (a.nota ?? 0), 0);
    return { mediaNota: soma / list.length, totalAval: list.length };
  }, [avaliacoes]);

  const { hoje, proximos, hojeList, proximosList } = useMemo(() => {
    const now = new Date();
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const ativos = upcoming
      .filter((a) => a.status !== 'cancelado')
      .sort((a, b) => +new Date(a.dataHora) - +new Date(b.dataHora));
    const doDia = ativos.filter((a) => isSameDay(new Date(a.dataHora), now));
    // "Próximos" = somente dias POSTERIORES a hoje (não inclui os de hoje).
    const futuros = ativos.filter((a) => {
      const d = new Date(a.dataHora);
      d.setHours(0, 0, 0, 0);
      return d.getTime() > startToday.getTime();
    });
    return {
      hoje: doDia.length,
      proximos: futuros.length,
      hojeList: doDia,
      proximosList: futuros,
    };
  }, [upcoming]);

  const cards = [
    { key: 'caixa', label: t('nav.caixa'), desc: t('prof.card.caixa.desc'), icon: Wallet, to: '/profissional/caixa', perm: 'caixa' },
    { key: 'clientes', label: t('nav.clientes'), desc: t('prof.card.clientes.desc'), icon: Users, to: '/profissional/clientes', perm: 'clientes' },
    { key: 'lista', label: t('prof.card.lista.label'), desc: t('prof.card.lista.desc'), icon: Hourglass, to: '/profissional/lista-espera', perm: 'lista_espera' },
    { key: 'produtos', label: t('prof.card.produtos.label'), desc: t('prof.card.produtos.desc'), icon: ShoppingBag, to: '/profissional/produtos', perm: 'vender_produtos' },
    { key: 'fichas', label: t('prof.card.fichas.label'), desc: t('prof.card.fichas.desc'), icon: ClipboardList, to: '/profissional/modelos-ficha', perm: null },
    { key: 'termos', label: t('prof.card.termos.label'), desc: t('prof.card.termos.desc'), icon: FileSignature, to: '/profissional/modelos-termo', perm: null },
  ].filter((c) => c.perm == null || hasPermissao(c.perm));

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-primary md:text-3xl">
          {t('prof.home.hello')}, {userNome?.split(' ')[0] ?? t('prof.role')} 👋
        </h1>
        <p className="text-sm text-ink-muted">{t('prof.home.subtitle')}</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <PendingAppointmentsCard profissionalId={userId ?? undefined} agendaPath="/profissional/agenda" />
        <button onClick={() => setListView('hoje')} className="h-full w-full text-left transition hover:opacity-90">
          <Kpi icon={<CalendarDays className="h-5 w-5" />} label={t('prof.home.kpiToday')} value={hoje} />
        </button>
        <button onClick={() => setListView('proximos')} className="h-full w-full text-left transition hover:opacity-90">
          <Kpi icon={<CalendarClock className="h-5 w-5" />} label={t('prof.home.kpiUpcoming')} value={proximos} />
        </button>
        <button
          onClick={() => navigate('/profissional/relatorios/detalhes/comissoes')}
          className="h-full w-full text-left transition hover:opacity-90"
        >
          <Kpi icon={<DollarSign className="h-5 w-5" />} label={t('prof.home.kpiCommission')} value={currency(comissaoMes)} />
        </button>
        <Kpi
          icon={<Star className="h-5 w-5" />}
          label={t('prof.home.kpiRatings')}
          value={totalAval > 0 ? `${mediaNota.toFixed(1)} ★ (${totalAval})` : 0}
        />
        <button
          onClick={() => navigate('/profissional/relatorios')}
          className="h-full w-full text-left transition hover:opacity-90"
        >
          <Kpi icon={<ChartColumn className="h-5 w-5" />} label={t('prof.home.kpiReports')} value={<ArrowRight className="h-6 w-6" aria-hidden />} />
        </button>
      </div>

      {/* Hub de acessos */}
      <div>
        <h2 className="mb-2 text-xs font-semibold text-ink-muted">{t('prof.home.access')}</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.key}
                onClick={() => navigate(c.to)}
                className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg"
              >
                <span className="rounded-md bg-primary/10 p-2 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="flex-1">
                  <p className="font-display text-base font-bold text-primary">{c.label}</p>
                  <p className="text-xs text-ink-muted">{c.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <Modal
        open={listView != null}
        onClose={() => setListView(null)}
        title={listView === 'hoje' ? t('prof.home.todayTitle') : t('prof.home.upcomingTitle')}
        subtitle={
          listView === 'hoje'
            ? `${hojeList.length} ${t('prof.home.apptsToday')}`
            : `${proximosList.length} ${t('prof.home.apptsAhead')}`
        }
        icon={listView === 'hoje' ? <CalendarDays className="h-6 w-6" /> : <CalendarClock className="h-6 w-6" />}
        size="lg"
      >
        {(() => {
          const list = listView === 'hoje' ? hojeList : proximosList;
          if (list.length === 0) {
            return (
              <EmptyState
                icon={<CalendarDays className="h-10 w-10" />}
                title={t('prof.home.emptyTitle')}
                description={
                  listView === 'hoje'
                    ? t('prof.home.emptyToday')
                    : t('prof.home.emptyUpcoming')
                }
              />
            );
          }
          return (
            <ul className="space-y-2">
              {list.map((a) => {
                const status = (a.status ?? 'pendente') as AppointmentStatus;
                return (
                  <li key={a.id}>
                    <button
                      onClick={() => {
                        setListView(null);
                        navigate('/profissional/agenda');
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-divider bg-white p-3 text-left transition hover:bg-bg"
                    >
                      <Avatar src={a.clienteAvatar} name={a.clienteNome ?? '?'} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-primary">
                          {a.clienteNome ?? t('common.cliente')}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {a.servicoNome ?? t('common.servico')}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-xs font-bold text-primary">
                          {listView === 'hoje' ? fmtHora(a.dataHora) : fmtDiaHora(a.dataHora)}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_CLASS[status]}`}>
                          {t(STATUS_KEY[status])}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          );
        })()}
      </Modal>
    </div>
  );
}

function Kpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <Card className="flex items-center gap-3">
      <span className="rounded-md bg-soft-green p-2 text-primary">{icon}</span>
      <div>
        <p className="num text-xl font-bold text-primary">{value}</p>
        <p className="text-xs text-ink-muted">{label}</p>
      </div>
    </Card>
  );
}
