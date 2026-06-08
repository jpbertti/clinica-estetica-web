import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Bell,
  CalendarCheck,
  CalendarOff,
  CheckCircle,
  Construction,
  Layers,
  Star,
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
import { useT, useI18n } from '@/i18n';
import { renderNotif } from '@/features/notificacoes/display';

export default function ProfissionalNotificacoesPage() {
  const { userId } = useAuth();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const queryKey = ['prof', 'notificacoes', userId] as const;

  const { data: items = [], isLoading: loading } = useQuery({
    queryKey,
    queryFn: () => notificationsRepo.listForUser(userId as string),
    enabled: !!userId,
  });

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const lidas = useMemo(() => items.filter((n) => n.isLida), [items]);

  const lidasAgrupadas = useMemo(() => {
    const map = new Map<string, NotificationModel[]>();
    for (const n of lidas) {
      const label = relativeDateLabel(new Date(n.dataCriacao), t, lang);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    }
    return Array.from(map.entries());
  }, [lidas, t, lang]);

  const handleMarkRead = async (id: string) => {
    // atualização otimista para resposta imediata
    qc.setQueryData<NotificationModel[]>(queryKey, (old) =>
      (old ?? []).map((n) => (n.id === id ? { ...n, isLida: true } : n)),
    );
    try {
      await notificationsRepo.markRead(id);
      notifyChanged();
    } catch (e: any) {
      toast.error(e?.message ?? t('notif.markReadError'));
    } finally {
      qc.invalidateQueries({ queryKey });
    }
  };

  const handleMarkAll = async () => {
    if (!userId) return;
    qc.setQueryData<NotificationModel[]>(queryKey, (old) =>
      (old ?? []).map((n) => ({ ...n, isLida: true })),
    );
    try {
      await notificationsRepo.markAllRead(userId);
      notifyChanged();
    } catch (e: any) {
      toast.error(e?.message ?? t('notif.markAllError'));
    } finally {
      qc.invalidateQueries({ queryKey });
    }
  };

  const hasUnread = novas.length > 0;

  return (
    <div>
      <PageHeader
        title={t('common.notificacoes')}
        subtitle={
          hasUnread
            ? `${novas.length} ${novas.length === 1 ? t('notif.new1') : t('notif.newN')}`
            : t('notif.allClear')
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
            {t('notif.markAll')}
          </button>
        }
      />

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell className="h-10 w-10" />} title={t('notif.none')} />
      ) : (
        <div className="space-y-6">
          {novas.length > 0 && (
            <Section title={t('notif.sectionNew')}>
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
              title={i === 0 && novas.length > 0 ? t('notif.sectionPrevious') : label}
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
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { titulo, mensagem } = renderNotif(n, lang, t);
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
            {titulo}
          </p>
          <p className={cn('mt-1 text-sm', n.isLida ? 'text-ink-muted/80' : 'text-ink')}>
            {mensagem}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
            {hh}:{mi} · {t(categoryLabelKey(n.tipo))}
          </p>
        </div>
        {!n.isLida && (
          <span className="ml-auto h-2 w-2 rounded-full bg-accent" aria-label={t('notif.unread')} />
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
    case 'avaliacao_recebida':
      return Star;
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

function categoryLabelKey(tipo?: string | null) {
  switch (tipo) {
    case 'agendamento':
      return 'notif.cat.agendamento';
    case 'cancelamento':
      return 'notif.cat.cancelamento';
    case 'reagendamento':
      return 'notif.cat.reagendamento';
    case 'confirmado':
    case 'concluido':
    case 'status_change':
      return 'notif.cat.atualizacao';
    case 'avaliacao':
      return 'notif.cat.agradecimento';
    case 'avaliacao_recebida':
      return 'notif.cat.avaliacaoRecebida';
    case 'novo_usuario':
      return 'notif.cat.novoCliente';
    case 'novo_procedimento':
      return 'notif.cat.novoProcedimento';
    case 'novo_profissional':
      return 'notif.cat.novaContratacao';
    case 'pagamento':
      return 'notif.cat.pagamento';
    case 'no_show':
      return 'notif.cat.noShow';
    case 'logger':
      return 'notif.cat.historico';
    default:
      return 'notif.cat.sistema';
  }
}

/** Avisa o restante do app (ex: badge do sino no shell) que as notificações mudaram. */
export const NOTIF_CHANGED_EVENT = 'notif:changed';
function notifyChanged() {
  window.dispatchEvent(new CustomEvent(NOTIF_CHANGED_EVENT));
}

function relativeDateLabel(date: Date, t: (k: string) => string, lang: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() === today.getTime()) return t('date.today');
  if (d.getTime() === yest.getTime()) return t('date.yesterday');
  return d.toLocaleDateString(lang, { day: '2-digit', month: 'long', year: 'numeric' });
}
