import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  CalendarCheck,
  CalendarOff,
  CheckCircle,
  Coins,
  Construction,
  CreditCard,
  Layers,
  MapPin,
  Phone,
  Sparkles,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { notificationsRepo } from '@/repositories/notifications';
import { supabase } from '@/lib/supabase';
import { currency } from '@/utils/format';
import type { NotificationModel } from '@/types/models';
import { useT, useI18n, type TParams } from '@/i18n';
import { renderNotif } from '@/features/notificacoes/display';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { COLOR_ACCENT, COLOR_DIVIDER, COLOR_PRIMARY } from '@/theme/tokens';
import { cn } from '@/lib/cn';

type TFunc = (key: string, params?: TParams) => string;


/** Avisa o shell (badge do sino) que as notificações mudaram. */
function notifyChanged() {
  window.dispatchEvent(new CustomEvent('notif:changed'));
}

function iconFor(tipo?: string | null, className = 'h-5 w-5') {
  switch (tipo) {
    case 'agendamento': return <CalendarCheck className={className} />;
    case 'cancelamento': return <X className={className} />;
    case 'reagendamento': return <CalendarOff className={className} />;
    case 'confirmado':
    case 'concluido':
    case 'status_change': return <CheckCircle className={className} />;
    case 'avaliacao':
    case 'avaliacao_recebida': return <Sparkles className={className} />;
    case 'boas_vindas': return <Sparkles className={className} />;
    case 'pagamento': return <Wallet className={className} />;
    case 'assinatura': return <CreditCard className={className} />;
    case 'fidelidade': return <Coins className={className} />;
    case 'novo_usuario': return <UserPlus className={className} />;
    case 'novo_procedimento': return <Layers className={className} />;
    case 'novo_profissional': return <Construction className={className} />;
    default: return <Bell className={className} />;
  }
}

function categoryLabel(tipo: string | null | undefined, t: TFunc) {
  switch (tipo) {
    case 'agendamento': return t('un.cat.agendamento');
    case 'cancelamento': return t('un.cat.cancelamento');
    case 'reagendamento': return t('un.cat.reagendamento');
    case 'confirmado':
    case 'concluido':
    case 'status_change': return t('un.cat.atualizacao');
    case 'avaliacao': return t('un.cat.avaliacao');
    case 'avaliacao_recebida': return t('un.cat.avaliacaoRecebida');
    case 'boas_vindas': return t('un.cat.boasVindas');
    case 'novo_usuario': return t('un.cat.novoUsuario');
    case 'novo_procedimento': return t('un.cat.novoProcedimento');
    case 'novo_profissional': return t('un.cat.novoProfissional');
    case 'pagamento': return t('un.cat.pagamento');
    case 'assinatura': return t('un.cat.assinatura');
    case 'fidelidade': return t('un.cat.fidelidade');
    case 'no_show': return t('un.cat.noShow');
    case 'foto': return t('un.cat.foto');
    case 'logger': return t('un.cat.logger');
    default: return t('un.cat.sistema');
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmtHora = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDataHora = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));

function fullDateLabel(iso: string, lang: string, t: TFunc): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yest = new Date(today.getTime() - 86400000);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return t('un.today');
  if (day.getTime() === yest.getTime()) return t('un.yesterday');
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

/**
 * Modal de notificações do usuário (profissional/cliente) — mesma UX do sino do
 * admin: lista (Novas/Anteriores) + tela de detalhes ao tocar. Lê de `notificacoes`.
 */
/**
 * Lista de notificações do usuário. `tabs` aparece logo abaixo do título (central de
 * avisos do admin: Notificações | Atividades); `instant` tira a animação de entrada
 * quando o modal só troca de aba.
 */
export function UserNotificationsModal({
  userId,
  onClose,
  tabs,
  instant,
}: {
  userId: string;
  onClose: () => void;
  tabs?: ReactNode;
  instant?: boolean;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [items, setItems] = useState<NotificationModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<NotificationModel | null>(null);

  const load = (silent = false) => {
    if (!silent) setLoading(true);
    notificationsRepo
      .listForUser(userId)
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => { if (!silent) setLoading(false); });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (detail) setDetail(null);
      else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [detail, onClose]);

  const marcarComoLida = (id: string) => {
    setItems((arr) => arr.map((n) => (n.id === id ? { ...n, isLida: true } : n)));
    notificationsRepo.markRead(id).then(notifyChanged).catch(() => {});
  };
  const marcarTodas = () => {
    setItems((arr) => arr.map((n) => ({ ...n, isLida: true })));
    notificationsRepo.markAllRead(userId).then(notifyChanged).catch(() => {});
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const anteriores = useMemo(() => items.filter((n) => n.isLida), [items]);
  const grupos = useMemo(() => {
    const m = new Map<string, NotificationModel[]>();
    for (const n of anteriores) {
      const k = fullDateLabel(n.dataCriacao, lang, t);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(n);
    }
    return Array.from(m.entries());
  }, [anteriores, lang, t]);

  const onTap = (n: NotificationModel) => {
    if (!n.isLida) marcarComoLida(n.id);
    setDetail({ ...n, isLida: true });
  };

  return (
    <div className={cn('modal-overlay', instant && '!animate-none')}>
      <div className={cn('modal-panel max-w-lg bg-bg', instant && '!animate-none')}>
        {/* Header */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-between">
            <button type="button" onClick={onClose} className="rounded-full p-1.5 transition-colors hover:bg-black/5 text-primary" aria-label={t('common.fechar')}>
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-2xl font-bold text-primary">{t('common.notificacoes')}</h2>
            <span className="w-8" />
          </div>
          {tabs && <div className="mt-3">{tabs}</div>}
          {novas.length > 0 && (
            <div className="mt-3 flex justify-center">
              <button type="button" onClick={marcarTodas} className="link-action text-xs">
                {t('un.markAllRead')}
              </button>
            </div>
          )}
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex justify-center py-20">
              <Spinner size="md" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState className="pt-16" icon={<Bell />} title={t('un.empty')} />
          ) : (
            <>
              {novas.length > 0 && (
                <>
                  <p className="font-display text-lg font-bold text-primary">{t('un.new')}</p>
                  <div className="mt-4 space-y-4">
                    {novas.map((n) => <NotifCard key={n.id} n={n} onTap={() => onTap(n)} />)}
                  </div>
                  <div className="h-6" />
                </>
              )}
              {grupos.map(([label, list], gi) => (
                <div key={label} className={gi === 0 && novas.length > 0 ? '' : 'mt-6'}>
                  {gi === 0 && novas.length > 0 ? (
                    <p className="font-display text-lg font-bold text-primary">{t('un.previous')}</p>
                  ) : (
                    <p className="font-display text-sm font-bold text-primary/40">{label}</p>
                  )}
                  <div className="mt-4 space-y-4">
                    {list.map((n) => <NotifCard key={n.id} n={n} onTap={() => onTap(n)} />)}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {detail && <DetalheNotificacao n={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function NotifCard({ n, onTap }: { n: NotificationModel; onTap: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { titulo, mensagem } = renderNotif(n, lang, t);
  return (
    <button type="button"
      onClick={onTap}
      className="relative block w-full rounded-[20px] bg-bg-card p-4 text-left shadow-card transition-shadow hover:shadow-elev"
      style={{ borderLeft: !n.isLida ? `4px solid ${COLOR_ACCENT}` : undefined, border: n.isLida ? `1px solid ${COLOR_DIVIDER}` : undefined }}
    >
      {!n.isLida && <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-accent" />}
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent-bright">
          {iconFor(n.tipo)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold" style={{ color: n.isLida ? `${COLOR_PRIMARY}99` : COLOR_PRIMARY }}>{titulo}</p>
          <p className="mt-1 line-clamp-2 text-sm leading-[1.4] text-ink-light">{mensagem}</p>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs font-bold text-accent-bright/80">
              {fmtHora(n.dataCriacao)} · {categoryLabel(n.tipo, t)}
            </span>
            <ArrowRight className="h-3 w-3 text-accent-bright/50" />
          </div>
        </div>
      </div>
    </button>
  );
}

function DetalheNotificacao({ n, onClose }: { n: NotificationModel; onClose: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [clinica, setClinica] = useState<{ nome: string | null; endereco: string | null; telefone: string | null } | null>(null);

  // Carrega a clínica da notificação para o usuário saber de onde ela veio.
  useEffect(() => {
    if (!n.clinicaId) { setClinica(null); return; }
    let cancel = false;
    supabase
      .from('configuracoes_clinica')
      .select('nome_comercial, endereco, telefone_fixo, whatsapp')
      .eq('clinica_id', n.clinicaId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancel || !data) return;
        setClinica({
          nome: data.nome_comercial ?? null,
          endereco: data.endereco ?? null,
          telefone: data.telefone_fixo || data.whatsapp || null,
        });
      });
    return () => { cancel = true; };
  }, [n.clinicaId]);

  const valorPago =
    n.tipo === 'pagamento' && n.metadata && typeof (n.metadata as any).valor === 'number'
      ? ((n.metadata as any).valor as number)
      : null;

  const { titulo, mensagem } = renderNotif(n, lang, t);

  return (
    <div role="presentation" className="modal-overlay z-[60]" onClick={onClose}>
      <div role="presentation" className="modal-panel max-w-lg bg-bg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-4">
          <button type="button" onClick={onClose} className="rounded-full p-1.5 transition-colors hover:bg-black/5 text-primary" aria-label={t('common.voltar')}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-base font-bold text-primary">{t('un.detailTitle')}</h3>
          <span className="w-9" />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="rounded-[24px] bg-bg-card p-6 shadow-elev">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                {iconFor(n.tipo, 'h-6 w-6')}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-xl font-bold text-primary">{titulo}</h4>
                <p className="text-xs font-medium text-ink-light">{fmtDataHora(n.dataCriacao, lang)}</p>
              </div>
            </div>

            <div className="my-6 border-t border-divider" />

            {/* Boas-vindas: sem detalhes — apenas a mensagem de saudação. */}
            {n.tipo !== 'boas_vindas' && (
              <>
                <InfoRow label={t('un.type')} value={categoryLabel(n.tipo, t)} />
                {valorPago != null && <InfoRow label={t('un.amountPaid')} value={currency(valorPago)} />}
                <p className="meta-label mt-6">{t('un.message')}</p>
              </>
            )}
            <p className="mt-2 whitespace-pre-line text-base leading-[1.5] text-primary/80">{mensagem}</p>

            {/* Clínica de origem da notificação (nome, endereço, telefone). */}
            {n.tipo !== 'boas_vindas' && clinica && (clinica.nome || clinica.endereco || clinica.telefone) && (
              <>
                <div className="my-6 border-t border-divider" />
                <p className="meta-label">{t('un.clinic')}</p>
                <div className="mt-3 space-y-2">
                  {clinica.nome && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm font-semibold text-primary">{clinica.nome}</span>
                    </div>
                  )}
                  {clinica.endereco && (
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm text-primary/80">{clinica.endereco}</span>
                    </div>
                  )}
                  {clinica.telefone && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm text-primary/80">{clinica.telefone}</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="h-4" />
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center">
      <span className="meta-label flex-[2]">{label}</span>
      <span className="flex-[3] text-sm font-semibold text-primary">{value}</span>
    </div>
  );
}
