import { useEffect, useMemo, useState } from 'react';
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

type TFunc = (key: string, params?: TParams) => string;

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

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
export function UserNotificationsModal({ userId, onClose }: { userId: string; onClose: () => void }) {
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
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[6vh]">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-elev" style={{ backgroundColor: '#F6F4EF' }}>
        {/* Header */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-between">
            <button onClick={onClose} className="rounded-full p-1.5 transition-colors hover:bg-black/5" style={{ color: COLOR_PRIMARY }} aria-label={t('common.fechar')}>
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-[22px] font-bold" style={{ color: COLOR_PRIMARY }}>{t('common.notificacoes')}</h2>
            <span className="w-8" />
          </div>
          {novas.length > 0 && (
            <div className="mt-3 flex justify-center">
              <button onClick={marcarTodas} className="text-[11px] font-bold uppercase tracking-[1.2px]" style={{ color: COLOR_ACCENT }}>
                {t('un.markAllRead')}
              </button>
            </div>
          )}
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center pt-20 text-center">
              <Bell className="h-16 w-16" style={{ color: `${COLOR_ACCENT}33` }} />
              <p className="mt-4 text-lg font-bold" style={{ color: COLOR_PRIMARY }}>{t('un.empty')}</p>
            </div>
          ) : (
            <>
              {novas.length > 0 && (
                <>
                  <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>{t('un.new')}</p>
                  <div className="mt-4 space-y-4">
                    {novas.map((n) => <NotifCard key={n.id} n={n} onTap={() => onTap(n)} />)}
                  </div>
                  <div className="h-6" />
                </>
              )}
              {grupos.map(([label, list], gi) => (
                <div key={label} className={gi === 0 && novas.length > 0 ? '' : 'mt-6'}>
                  {gi === 0 && novas.length > 0 ? (
                    <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>{t('un.previous')}</p>
                  ) : (
                    <p className="font-display text-sm font-bold tracking-[1px]" style={{ color: `${COLOR_PRIMARY}66` }}>{label}</p>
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
    <button
      onClick={onTap}
      className="relative block w-full rounded-[20px] bg-white p-4 text-left shadow-card transition-shadow hover:shadow-elev"
      style={{ borderLeft: !n.isLida ? `4px solid ${COLOR_ACCENT}` : undefined, border: n.isLida ? '1px solid #E0E0E0' : undefined }}
    >
      {!n.isLida && <span className="absolute right-3 top-3 h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_ACCENT }} />}
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}>
          {iconFor(n.tipo)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold" style={{ color: n.isLida ? `${COLOR_PRIMARY}99` : COLOR_PRIMARY }}>{titulo}</p>
          <p className="mt-1 line-clamp-2 text-[13px] leading-[1.4] text-gray-600">{mensagem}</p>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-[0.5px]" style={{ color: `${COLOR_ACCENT}CC` }}>
              {fmtHora(n.dataCriacao)} · {categoryLabel(n.tipo, t)}
            </span>
            <ArrowRight className="h-3 w-3" style={{ color: `${COLOR_ACCENT}80` }} />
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
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[6vh]" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-elev" style={{ backgroundColor: '#F6F4EF' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-4">
          <button onClick={onClose} className="rounded-full p-1.5 transition-colors hover:bg-black/5" style={{ color: COLOR_PRIMARY }} aria-label={t('common.voltar')}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-base font-bold tracking-[1.2px]" style={{ color: COLOR_PRIMARY }}>{t('un.detailTitle')}</h3>
          <span className="w-9" />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="rounded-[24px] bg-white p-6 shadow-elev">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}>
                {iconFor(n.tipo, 'h-6 w-6')}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>{titulo}</h4>
                <p className="text-xs font-medium text-gray-500">{fmtDataHora(n.dataCriacao, lang)}</p>
              </div>
            </div>

            <div className="my-6 border-t border-divider" />

            {/* Boas-vindas: sem detalhes — apenas a mensagem de saudação. */}
            {n.tipo !== 'boas_vindas' && (
              <>
                <InfoRow label={t('un.type')} value={categoryLabel(n.tipo, t)} />
                {valorPago != null && <InfoRow label={t('un.amountPaid')} value={currency(valorPago)} />}
                <p className="mt-6 text-xs font-bold tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>{t('un.message')}</p>
              </>
            )}
            <p className="mt-2 whitespace-pre-line text-[15px] leading-[1.5]" style={{ color: `${COLOR_PRIMARY}CC` }}>{mensagem}</p>

            {/* Clínica de origem da notificação (nome, endereço, telefone). */}
            {n.tipo !== 'boas_vindas' && clinica && (clinica.nome || clinica.endereco || clinica.telefone) && (
              <>
                <div className="my-6 border-t border-divider" />
                <p className="text-xs font-bold tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>{t('un.clinic')}</p>
                <div className="mt-3 space-y-2.5">
                  {clinica.nome && (
                    <div className="flex items-center gap-2.5">
                      <Building2 className="h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
                      <span className="text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>{clinica.nome}</span>
                    </div>
                  )}
                  {clinica.endereco && (
                    <div className="flex items-start gap-2.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
                      <span className="text-sm" style={{ color: `${COLOR_PRIMARY}CC` }}>{clinica.endereco}</span>
                    </div>
                  )}
                  {clinica.telefone && (
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
                      <span className="text-sm" style={{ color: `${COLOR_PRIMARY}CC` }}>{clinica.telefone}</span>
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
      <span className="flex-[2] text-xs font-bold tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>{label}</span>
      <span className="flex-[3] text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>{value}</span>
    </div>
  );
}
