import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Bell,
  CalendarCheck,
  CalendarOff,
  CheckCircle,
  Construction,
  Layers,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { notificationsRepo } from '@/repositories/notifications';
import type { NotificationModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { cn } from '@/lib/cn';

export default function ProfissionalNotificacoesPage() {
  const { userId } = useAuth();
  const [items, setItems] = useState<NotificationModel[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async (silent = false) => {
    if (!userId) return;
    if (!silent) setLoading(true);
    try {
      const list = await notificationsRepo.listForUser(userId);
      setItems(list);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const lidas = useMemo(() => items.filter((n) => n.isLida), [items]);

  const lidasAgrupadas = useMemo(() => {
    const map = new Map<string, NotificationModel[]>();
    for (const n of lidas) {
      const label = relativeDateLabel(new Date(n.dataCriacao));
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    }
    return Array.from(map.entries());
  }, [lidas]);

  const handleMarkRead = async (id: string) => {
    // atualização otimista para resposta imediata
    setItems((arr) => arr.map((n) => (n.id === id ? { ...n, isLida: true } : n)));
    try {
      await notificationsRepo.markRead(id);
      notifyChanged();
      await load(true); // reconcilia com o estado real do banco
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao marcar como lida.');
      await load(true);
    }
  };

  const handleMarkAll = async () => {
    if (!userId) return;
    setItems((arr) => arr.map((n) => ({ ...n, isLida: true })));
    try {
      await notificationsRepo.markAllRead(userId);
      notifyChanged();
      await load(true);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao marcar todas.');
      await load(true);
    }
  };

  const hasUnread = novas.length > 0;

  return (
    <div>
      <PageHeader
        title="Notificações"
        subtitle={
          hasUnread
            ? `${novas.length} ${novas.length === 1 ? 'nova' : 'novas'}`
            : 'Tudo em dia'
        }
        actions={
          <button
            onClick={handleMarkAll}
            disabled={!hasUnread}
            className={cn(
              'text-[11px] font-bold uppercase tracking-widest',
              hasUnread ? 'text-accent hover:underline' : 'text-ink-muted/60'
            )}
          >
            Marcar todas como lidas
          </button>
        }
      />

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell className="h-10 w-10" />} title="Nenhuma notificação" />
      ) : (
        <div className="space-y-6">
          {novas.length > 0 && (
            <Section title="Novas">
              <div className="space-y-3">
                {novas.map((n) => (
                  <NotificationCard key={n.id} n={n} onClick={() => handleMarkRead(n.id)} />
                ))}
              </div>
            </Section>
          )}
          {lidasAgrupadas.map(([label, group], i) => (
            <Section
              key={label}
              title={i === 0 && novas.length > 0 ? 'Anteriores' : label}
              subTitle={i === 0 && novas.length > 0 ? label : undefined}
            >
              <div className="space-y-3">
                {group.map((n) => (
                  <NotificationCard key={n.id} n={n} />
                ))}
              </div>
            </Section>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  subTitle,
  children,
}: {
  title: string;
  subTitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-3 font-display text-xl font-bold text-primary">{title}</p>
      {subTitle && (
        <p className="-mt-1 mb-3 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
          {subTitle}
        </p>
      )}
      {children}
    </div>
  );
}

function NotificationCard({
  n,
  onClick,
}: {
  n: NotificationModel;
  onClick?: () => void;
}) {
  const Icon = iconForType(n.tipo);
  const date = new Date(n.dataCriacao);
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return (
    <Card
      className={cn(
        '!p-0 relative flex gap-3 cursor-default overflow-hidden',
        onClick && 'cursor-pointer hover:bg-bg'
      )}
      onClick={onClick}
    >
      {!n.isLida && <span className="absolute left-0 top-0 h-full w-1 bg-accent" />}
      <div className="flex flex-1 items-start gap-4 px-5 py-4">
        <span className="rounded-full bg-bg p-3 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div className="flex-1">
          <p
            className={cn(
              'font-display text-base font-bold',
              n.isLida ? 'text-primary/60' : 'text-primary'
            )}
          >
            {n.titulo}
          </p>
          <p className={cn('mt-1 text-sm', n.isLida ? 'text-ink-muted/80' : 'text-ink')}>
            {n.mensagem}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
            {hh}:{mi} · {categoryLabel(n.tipo)}
          </p>
        </div>
        {!n.isLida && (
          <span className="ml-auto h-2 w-2 rounded-full bg-accent" aria-label="Não lida" />
        )}
      </div>
    </Card>
  );
}

function iconForType(tipo?: string | null) {
  switch (tipo) {
    case 'agendamento':
      return CalendarCheck;
    case 'cancelamento':
      return X;
    case 'reagendamento':
      return CalendarOff;
    case 'confirmado':
    case 'concluido':
    case 'status_change':
      return CheckCircle;
    case 'avaliacao':
      return Sparkles;
    case 'novo_usuario':
      return UserPlus;
    case 'novo_procedimento':
      return Layers;
    case 'novo_profissional':
      return Construction;
    default:
      return Bell;
  }
}

function categoryLabel(tipo?: string | null) {
  switch (tipo) {
    case 'agendamento':
      return 'Novo Agendamento';
    case 'cancelamento':
      return 'Cancelamento';
    case 'reagendamento':
      return 'Reagendamento';
    case 'confirmado':
    case 'concluido':
    case 'status_change':
      return 'Atualização';
    case 'avaliacao':
      return 'Agradecimento';
    case 'novo_usuario':
      return 'Novo Cliente';
    case 'novo_procedimento':
      return 'Novo Procedimento';
    case 'novo_profissional':
      return 'Nova Contratação';
    case 'pagamento':
      return 'Pagamento';
    case 'no_show':
      return 'No-show';
    case 'logger':
      return 'Histórico';
    default:
      return 'Sistema';
  }
}

/** Avisa o restante do app (ex: badge do sino no shell) que as notificações mudaram. */
export const NOTIF_CHANGED_EVENT = 'notif:changed';
function notifyChanged() {
  window.dispatchEvent(new CustomEvent(NOTIF_CHANGED_EVENT));
}

function relativeDateLabel(date: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() === today.getTime()) return 'Hoje';
  if (d.getTime() === yest.getTime()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}
