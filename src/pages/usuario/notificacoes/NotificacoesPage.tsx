import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  Bell,
  BellOff,
  CalendarDays,
  CheckCircle2,
  IdCard,
  RefreshCcw,
  RefreshCw,
  Settings,
  Sparkles,
  Tag,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { notificationsRepo } from '@/repositories/notifications';
import type { NotificationModel } from '@/types/models';
import { cn } from '@/lib/cn';

import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

const EMPTY: NotificationModel[] = [];

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function fullDateLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yest = new Date(today);
  yest.setDate(yest.getDate() - 1);
  const dDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (dDate.getTime() === today.getTime()) return 'Hoje';
  if (dDate.getTime() === yest.getTime()) return 'Ontem';
  return `${d.getDate()} de ${MESES[d.getMonth()]}`;
}

function formattedTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function iconForTipo(tipo?: string | null) {
  switch (tipo) {
    case 'agendamento': return CalendarDays;
    case 'cancelamento': return X;
    case 'reagendamento': return RefreshCw;
    case 'confirmado':
    case 'concluido':
    case 'status_change': return CheckCircle2;
    case 'avaliacao': return Sparkles;
    case 'novo_usuario': return UserPlus;
    case 'novo_procedimento': return Award;
    case 'novo_profissional': return IdCard;
    case 'config_change': return Settings;
    case 'promocao': return Tag;
    default: return Bell;
  }
}

function categoryForTipo(tipo?: string | null) {
  switch (tipo) {
    case 'agendamento': return 'NOVO AGENDAMENTO';
    case 'cancelamento': return 'CANCELAMENTO';
    case 'reagendamento': return 'REAGENDAMENTO';
    case 'confirmado':
    case 'concluido':
    case 'status_change': return 'ATUALIZAÇÃO';
    case 'avaliacao': return 'AGRADECIMENTO';
    case 'novo_usuario': return 'NOVO CLIENTE';
    case 'novo_procedimento': return 'NOVO PROCEDIMENTO';
    case 'novo_profissional': return 'NOVA CONTRATAÇÃO';
    case 'config_change': return 'CONFIGURAÇÃO ALTERADA';
    case 'promocao': return 'PROMOÇÃO';
    default: return 'SISTEMA';
  }
}

export default function NotificacoesPage() {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const queryKey = ['cliente', 'notificacoes', userId] as const;
  const { data: items = EMPTY, isLoading: loading, refetch } = useQuery({
    queryKey,
    enabled: !!userId,
    queryFn: () => notificationsRepo.listForUser(userId as string),
  });

  const markRead = async (id: string) => {
    qc.setQueryData<NotificationModel[]>(queryKey, (old) =>
      (old ?? []).map((y) => (y.id === id ? { ...y, isLida: true } : y)),
    );
    try {
      await notificationsRepo.markRead(id);
    } finally {
      qc.invalidateQueries({ queryKey });
    }
  };

  const markAllRead = async () => {
    if (!userId) return;
    qc.setQueryData<NotificationModel[]>(queryKey, (old) =>
      (old ?? []).map((y) => ({ ...y, isLida: true })),
    );
    try {
      await notificationsRepo.markAllRead(userId);
    } finally {
      qc.invalidateQueries({ queryKey });
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const lidasGroups = useMemo(() => {
    const lidas = items.filter((n) => n.isLida);
    const groups: { label: string; items: NotificationModel[] }[] = [];
    lidas.forEach((n) => {
      const label = fullDateLabel(n.dataCriacao);
      let g = groups.find((x) => x.label === label);
      if (!g) {
        g = { label, items: [] };
        groups.push(g);
      }
      g.items.push(n);
    });
    return groups;
  }, [items]);

  return (
    <div className="min-h-full" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto max-w-4xl">
        {/* Header */}
        <div className="-mx-4 -mt-6 px-4 pt-4 md:-mx-6 md:-mt-6 md:px-6 md:pt-6 lg:-mx-8 lg:px-8">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate(-1)}
              className="rounded-full p-2 transition hover:bg-black/5"
              aria-label="Voltar"
            >
              <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
            </button>
            <h1
              className="font-display text-xl font-bold md:text-2xl"
              style={{ color: COLOR_PRIMARY }}
            >
              Notificações
            </h1>
            <button
              onClick={refresh}
              disabled={refreshing}
              className="rounded-full p-2 transition hover:bg-black/5 disabled:opacity-50"
              aria-label="Atualizar"
            >
              <RefreshCcw
                className={cn('h-5 w-5', refreshing && 'animate-spin')}
                style={{ color: COLOR_PRIMARY }}
              />
            </button>
          </div>

          <div className="mt-3 flex justify-center pb-4">
            <button
              onClick={markAllRead}
              disabled={novas.length === 0}
              className="text-[11px] font-bold uppercase tracking-[1.2px] disabled:opacity-40"
              style={{ color: COLOR_ACCENT }}
            >
              Marcar todas como lidas
            </button>
          </div>
          <div className="border-b" style={{ borderColor: `${COLOR_ACCENT}33` }} />
        </div>

        {/* Content */}
        <div className="pt-4 pb-8">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyView />
          ) : (
            <>
              {novas.length > 0 && (
                <section className="mb-6">
                  <SectionLabel label="Novas" />
                  <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
                    {novas.map((n) => (
                      <NotificationCard key={n.id} n={n} onClick={() => markRead(n.id)} />
                    ))}
                  </div>
                </section>
              )}

              {lidasGroups.length > 0 && (
                <section>
                  {novas.length > 0 && <SectionLabel label="Anteriores" />}
                  {lidasGroups.map((g, idx) => (
                    <div key={g.label} className={cn(idx > 0 || novas.length > 0 ? 'mt-6' : '')}>
                      {(novas.length > 0 || idx > 0) && <DateLabel label={g.label} />}
                      {novas.length === 0 && idx === 0 && <SectionLabel label={g.label} />}
                      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
                        {g.items.map((n) => (
                          <NotificationCard key={n.id} n={n} />
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <p
      className="font-display text-base font-bold md:text-lg"
      style={{ color: COLOR_PRIMARY }}
    >
      {label}
    </p>
  );
}

function DateLabel({ label }: { label: string }) {
  return (
    <p
      className="font-display text-sm font-bold uppercase tracking-wide"
      style={{ color: `${COLOR_PRIMARY}66` }}
    >
      {label}
    </p>
  );
}

function NotificationCard({ n, onClick }: { n: NotificationModel; onClick?: () => void }) {
  const Icon = iconForTipo(n.tipo);
  const changes =
    n.metadata && typeof n.metadata === 'object' && Array.isArray((n.metadata as any).changes)
      ? ((n.metadata as any).changes as Array<{ field?: string; old?: any; new?: any }>)
      : null;

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative rounded-[20px] bg-white p-4 transition md:p-5',
        !n.isLida && 'cursor-pointer'
      )}
      style={{
        boxShadow: '0 4px 10px rgba(0,0,0,0.03)',
        ...(!n.isLida
          ? { borderLeft: `4px solid ${COLOR_ACCENT}` }
          : { border: '1px solid rgba(0,0,0,0.05)' }),
      }}
    >
      {!n.isLida && (
        <span
          className="absolute right-3 top-3 h-2 w-2 rounded-full"
          style={{ backgroundColor: COLOR_ACCENT }}
        />
      )}
      <div className="flex items-start gap-4">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: COLOR_BG }}
        >
          <Icon className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
        </div>
        <div className="flex-1 min-w-0">
          <p
            className={cn('font-display text-base font-bold leading-tight md:text-[17px]')}
            style={{ color: n.isLida ? `${COLOR_PRIMARY}99` : COLOR_PRIMARY }}
          >
            {n.titulo}
          </p>
          <p
            className={cn('mt-1 text-[13px] leading-relaxed')}
            style={{ color: n.isLida ? '#A0A0A0' : '#6B6B6B' }}
          >
            {n.mensagem}
          </p>

          {changes && changes.length > 0 && (
            <div className="mt-3 space-y-3">
              {changes.map((c, i) => (
                <ChangeCard key={i} field={c.field ?? 'Alteração'} oldVal={String(c.old ?? '-')} newVal={String(c.new ?? '-')} />
              ))}
            </div>
          )}

          <p
            className="mt-3 text-[11px] font-bold tracking-wide"
            style={{ color: '#A0A0A0', letterSpacing: '0.5px' }}
          >
            {formattedTime(n.dataCriacao)} · {categoryForTipo(n.tipo)}
          </p>
        </div>
      </div>
    </div>
  );
}

function ChangeCard({ field, oldVal, newVal }: { field: string; oldVal: string; newVal: string }) {
  return (
    <div
      className="rounded-xl p-3"
      style={{ backgroundColor: COLOR_BG, border: `1px solid ${COLOR_ACCENT}1A` }}
    >
      <p
        className="text-[10px] font-extrabold uppercase tracking-widest"
        style={{ color: COLOR_ACCENT }}
      >
        {field}
      </p>
      <div className="mt-3 rounded-lg bg-white px-3 py-2.5">
        <p className="text-[9px] font-bold uppercase text-[#A0A0A0]">Antigo:</p>
        <p className="text-[13px] text-[#999] line-through">{oldVal}</p>
      </div>
      <div
        className="mt-2 rounded-lg px-3 py-2.5"
        style={{ backgroundColor: `${COLOR_PRIMARY}0D`, border: `1px solid ${COLOR_PRIMARY}1A` }}
      >
        <p className="text-[9px] font-bold uppercase" style={{ color: COLOR_PRIMARY }}>
          Novo:
        </p>
        <p className="text-[13px] font-bold" style={{ color: COLOR_PRIMARY }}>
          {newVal}
        </p>
      </div>
    </div>
  );
}

function EmptyView() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
      <BellOff className="h-16 w-16" style={{ color: `${COLOR_ACCENT}40` }} />
      <p
        className="mt-4 font-display text-lg font-bold md:text-xl"
        style={{ color: COLOR_PRIMARY }}
      >
        Nenhuma notificação
      </p>
      <p className="mt-1 text-sm" style={{ color: `${COLOR_PRIMARY}80` }}>
        Você está em dia. Volte mais tarde.
      </p>
    </div>
  );
}
