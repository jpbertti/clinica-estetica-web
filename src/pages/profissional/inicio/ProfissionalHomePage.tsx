import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  FileSignature,
  Hourglass,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { Avatar } from '@/components/common/Avatar';
import type { AppointmentModel, AppointmentStatus } from '@/types/models';

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  pendente: 'Pendente',
  confirmado: 'Confirmado',
  cancelado: 'Cancelado',
  concluido: 'Concluído',
  no_show: 'Não compareceu',
  ausente: 'Ausente',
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
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const hasPermissao = useAuth((s) => s.hasPermissao);

  const [upcoming, setUpcoming] = useState<AppointmentModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [listView, setListView] = useState<'hoje' | 'proximos' | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    setLoading(true);
    appointmentsRepo
      .getUpcoming(userId)
      .then((list) => { if (!cancel) setUpcoming(list); })
      .catch(() => {})
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [userId]);

  const { hoje, proximos, hojeList, proximosList } = useMemo(() => {
    const now = new Date();
    const ativos = upcoming
      .filter((a) => a.status !== 'cancelado')
      .sort((a, b) => +new Date(a.dataHora) - +new Date(b.dataHora));
    const doDia = ativos.filter((a) => isSameDay(new Date(a.dataHora), now));
    return {
      hoje: doDia.length,
      proximos: ativos.length,
      hojeList: doDia,
      proximosList: ativos,
    };
  }, [upcoming]);

  const cards = [
    { key: 'caixa', label: 'Caixa', desc: 'Abrir, fechar, sangria e entradas', icon: Wallet, to: '/profissional/caixa', perm: 'caixa' },
    { key: 'clientes', label: 'Clientes', desc: 'Cadastrar e gerenciar clientes', icon: Users, to: '/profissional/clientes', perm: 'clientes' },
    { key: 'lista', label: 'Lista de espera', desc: 'Ver e encaixar clientes', icon: Hourglass, to: '/profissional/lista-espera', perm: 'lista_espera' },
    { key: 'produtos', label: 'Vender produtos', desc: 'Registrar venda de produtos', icon: ShoppingBag, to: '/profissional/produtos', perm: 'vender_produtos' },
    { key: 'fichas', label: 'Modelos de Ficha', desc: 'Suas fichas de avaliação', icon: ClipboardList, to: '/profissional/modelos-ficha', perm: null },
    { key: 'termos', label: 'Modelos de Termo', desc: 'Seus termos de consentimento', icon: FileSignature, to: '/profissional/modelos-termo', perm: null },
  ].filter((c) => c.perm == null || hasPermissao(c.perm));

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-primary md:text-3xl">
          Olá, {userNome?.split(' ')[0] ?? 'Profissional'} 👋
        </h1>
        <p className="text-sm text-ink-muted">Seu resumo e atalhos rápidos</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <button onClick={() => setListView('hoje')} className="h-full w-full text-left transition hover:opacity-90">
          <Kpi icon={<CalendarDays className="h-5 w-5" />} label="Atendimentos hoje" value={hoje} />
        </button>
        <button onClick={() => setListView('proximos')} className="h-full w-full text-left transition hover:opacity-90">
          <Kpi icon={<CalendarClock className="h-5 w-5" />} label="Próximos agendados" value={proximos} />
        </button>
        <button
          onClick={() => navigate('/profissional/relatorios')}
          className="h-full w-full text-left transition hover:opacity-90"
        >
          <Kpi icon={<ChartColumn className="h-5 w-5" />} label="Ver relatórios" value="→" />
        </button>
      </div>

      {/* Hub de acessos */}
      <div>
        <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">Acessos</h2>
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
        title={listView === 'hoje' ? 'Atendimentos de hoje' : 'Próximos agendados'}
        subtitle={
          listView === 'hoje'
            ? `${hojeList.length} atendimento(s) hoje`
            : `${proximosList.length} agendamento(s) à frente`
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
                title="Nada por aqui"
                description={
                  listView === 'hoje'
                    ? 'Você não tem atendimentos para hoje.'
                    : 'Você não tem próximos agendamentos.'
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
                          {a.clienteNome ?? 'Cliente'}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {a.servicoNome ?? 'Serviço'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-xs font-bold text-primary">
                          {listView === 'hoje' ? fmtHora(a.dataHora) : fmtDiaHora(a.dataHora)}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_CLASS[status]}`}>
                          {STATUS_LABEL[status]}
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

function Kpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <Card className="flex items-center gap-3">
      <span className="rounded-md bg-soft-green p-2 text-primary">{icon}</span>
      <div>
        <p className="font-display text-xl font-bold text-primary">{value}</p>
        <p className="text-[11px] text-ink-muted">{label}</p>
      </div>
    </Card>
  );
}
