import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Bell,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  History,
  Info,
  Settings,
  ShoppingBag,
  Star,
  User,
  UserPlus,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_ERROR = '#E57373';

/* ===== ícone + cor por tipo (lista) — espelha admin_atividades_page.dart ===== */
function listIcon(tipo: string, className: string) {
  switch (tipo) {
    case 'agendamento':
      return <Calendar className={className} />;
    case 'confirmacao':
      return <CheckCircle2 className={className} />;
    case 'cancelamento':
      return <XCircle className={className} />;
    case 'reagendamento':
      return <History className={className} />;
    case 'cliente':
      return <UserPlus className={className} />;
    case 'pagamento':
      return <Wallet className={className} />;
    case 'venda':
      return <ShoppingBag className={className} />;
    case 'avaliacao':
      return <Star className={className} />;
    default:
      return <Info className={className} />;
  }
}
function listColor(tipo: string): string {
  switch (tipo) {
    case 'agendamento':
    case 'confirmacao':
      return COLOR_PRIMARY;
    case 'cancelamento':
      return COLOR_ERROR;
    default:
      return COLOR_ACCENT; // cliente, pagamento, venda, default
  }
}

/* ===== ícone (detalhe) — espelha admin_atividade_detalhes_page.dart ===== */
function detailIcon(tipo: string, className: string) {
  switch (tipo) {
    case 'agendamento':
      return <Calendar className={className} />;
    case 'cliente':
      return <User className={className} />;
    case 'configuracao':
      return <Settings className={className} />;
    case 'profissional':
      return <Briefcase className={className} />;
    case 'avaliacao':
      return <Star className={className} />;
    default:
      return <Bell className={className} />;
  }
}

function tipoLabel(tipo: string): string {
  switch (tipo) {
    case 'agendamento': return 'Agendamento';
    case 'confirmacao': return 'Confirmação';
    case 'reagendamento': return 'Reagendamento';
    case 'cancelamento': return 'Cancelamento';
    case 'cliente': return 'Cliente';
    case 'configuracao': return 'Configuração';
    case 'profissional': return 'Profissional';
    case 'edicao': return 'Edição';
    case 'status_change':
    case 'mudanca_status': return 'Mudança de Status';
    case 'pagamento': return 'Pagamento';
    case 'venda': return 'Venda';
    case 'avaliacao': return 'Avaliação';
    case 'ficha': return 'Ficha de Avaliação';
    case 'termo': return 'Termo de Consentimento';
    case 'foto': return 'Fotos Antes/Depois';
    case 'conclusao':
    case 'concluido': return 'Conclusão';
    default:
      return tipo
        ? tipo
            .split(/[_\s]+/)
            .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
            .join(' ')
        : 'Sistema';
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmtHora = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtDataHora = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "HOJE" / "ONTEM" / "Segunda-feira, 30 de maio de 2026". */
function fullDateLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yest = new Date(today.getTime() - 86400000);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return 'HOJE';
  if (day.getTime() === yest.getTime()) return 'ONTEM';
  return `${cap(DIAS[d.getDay()])}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

const dInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtBR = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`;

/** Rótulos legíveis de campos (espelha _formatFieldLabel do Flutter). */
function fieldLabel(field: string): string {
  const formatted = field
    .split('_')
    .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
    .join(' ');
  const map: Record<string, string> = {
    'Nome Completo': 'Nome', 'Valor Total': 'Valor', 'Preco': 'Preço',
    'Preco Promocional': 'Preço Promocional', 'Ativo': 'Status de Ativação',
    'Cpf': 'CPF', 'Rg': 'RG', 'Data Nascimento': 'Data de Nascimento',
    'Celular': 'WhatsApp', 'Email': 'E-mail', 'Cep': 'CEP', 'Endereco': 'Endereço',
    'Bairro': 'Bairro/Região', 'Cidade': 'Cidade', 'Uf': 'UF', 'Genero': 'Gênero',
    'Profissao': 'Profissão', 'Observacoes': 'Notas Adicionais',
  };
  return map[formatted] ?? formatted;
}

type ChangeItem = { field: string; old: string; new: string };
function extractChanges(metadata?: Record<string, any> | null): ChangeItem[] {
  if (!metadata) return [];
  const raw = (metadata['changes'] ?? metadata['alteracoes']) as any[];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => {
      if (!c || typeof c !== 'object') return null;
      const oldV = c.old ?? c.antigo ?? c.de ?? '-';
      const newV = c.new ?? c.novo ?? c.para ?? '-';
      if (String(oldV) === String(newV)) return null;
      return { field: String(c.field ?? c.campo ?? 'Campo'), old: String(oldV), new: String(newV) };
    })
    .filter(Boolean) as ChangeItem[];
}

/**
 * Sino + tela de Atividades do admin — réplica fiel do app Flutter
 * (AdminAtividadesPage + AdminAtividadeDetalhesPage). Lê de `dashboard_atividades`.
 */
export function NotificationBell() {
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const checkUnread = () => {
    if (!clinicaId) return;
    dashboardRepo
      .countUnreadActivities(clinicaId)
      .then((c) => setUnread(c))
      .catch(() => {});
  };

  useEffect(() => {
    checkUnread();
    if (!clinicaId) return;
    const t = window.setInterval(checkUnread, 60000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  if (!clinicaId) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative rounded-full p-2 text-primary transition-colors hover:bg-bg"
        title="Atividades"
        aria-label="Atividades"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <AtividadesScreen
            clinicaId={clinicaId}
            onClose={() => {
              setOpen(false);
              checkUnread();
            }}
          />,
          document.body,
        )}
    </>
  );
}

function AtividadesScreen({ clinicaId, onClose }: { clinicaId: string; onClose: () => void }) {
  const [activities, setActivities] = useState<DashboardAtividade[]>([]);
  const [loading, setLoading] = useState(true);
  const [newestFirst, setNewestFirst] = useState(true);
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [showDate, setShowDate] = useState(false);
  const [users, setUsers] = useState<Array<{ id: string; nome_completo: string; tipo: string; email: string }>>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DashboardAtividade | null>(null);

  const load = () => {
    setLoading(true);
    dashboardRepo
      .getAllActivities(clinicaId, {
        start: start ?? undefined,
        end: end ?? undefined,
        userId: userId ?? undefined,
        newestFirst,
      })
      .then(setActivities)
      .catch(() => setActivities([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    dashboardRepo.getClinicMembers(clinicaId).then(setUsers).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, userId, newestFirst]);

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
    setActivities((arr) => arr.map((a) => (a.id === id ? { ...a, isLida: true } : a)));
    dashboardRepo.markActivityRead(id).catch(() => {});
  };

  const marcarTodas = async () => {
    setActivities((arr) => arr.map((a) => ({ ...a, isLida: true })));
    try {
      await dashboardRepo.markAllActivitiesRead(clinicaId);
    } catch {
      /* ignore */
    }
  };

  const novas = useMemo(() => activities.filter((a) => !a.isLida), [activities]);
  const anteriores = useMemo(() => activities.filter((a) => a.isLida), [activities]);
  const anterioresGrupos = useMemo(() => {
    const m = new Map<string, DashboardAtividade[]>();
    for (const a of anteriores) {
      const k = fullDateLabel(a.criadoEm);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(a);
    }
    return Array.from(m.entries());
  }, [anteriores]);

  const onTap = (a: DashboardAtividade) => {
    if (!a.isLida) marcarComoLida(a.id);
    setDetail({ ...a, isLida: true });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[6vh]">
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-elev"
        style={{ backgroundColor: '#F6F4EF' }}
      >
        {/* Header */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-between">
            <button
              onClick={onClose}
              className="rounded-full p-1.5 transition-colors hover:bg-black/5"
              style={{ color: COLOR_PRIMARY }}
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-[22px] font-bold" style={{ color: COLOR_PRIMARY }}>
              Atividades
            </h2>
            <button
              onClick={() => setNewestFirst((v) => !v)}
              className="rounded-full p-1.5 transition-colors hover:bg-black/5"
              style={{ color: COLOR_PRIMARY }}
              title={newestFirst ? 'Mais recentes primeiro' : 'Mais antigas primeiro'}
            >
              <ArrowUpDown className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-3 flex justify-center">
            <button
              onClick={marcarTodas}
              className="text-[11px] font-bold uppercase tracking-[1.2px]"
              style={{ color: COLOR_ACCENT }}
            >
              Marcar Todas como Lidas
            </button>
          </div>
        </div>

        {/* Filtro: período */}
        <div className="px-6 pt-3">
          <button
            onClick={() => setShowDate((v) => !v)}
            className="flex w-full items-center gap-3 rounded-[15px] border bg-white px-4 py-3"
            style={{ borderColor: '#E0E0E0' }}
          >
            <CalendarDays className="h-[18px] w-[18px]" style={{ color: COLOR_ACCENT }} />
            <span className="text-[13px] font-bold" style={{ color: COLOR_PRIMARY }}>
              {start && end ? `${fmtBR(start)} - ${fmtBR(end)}` : 'Filtrar por período'}
            </span>
            <span className="ml-auto">
              {start ? (
                <X
                  className="h-[18px] w-[18px] text-gray-400"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStart(null);
                    setEnd(null);
                    setShowDate(false);
                  }}
                />
              ) : (
                <ChevronDown className="h-[18px] w-[18px] text-gray-400" />
              )}
            </span>
          </button>
          {showDate && (
            <div className="mt-2 flex flex-wrap items-end gap-3 rounded-[15px] border bg-white p-3" style={{ borderColor: '#E0E0E0' }}>
              <label className="flex flex-col text-[11px] font-bold text-gray-500">
                De
                <input
                  type="date"
                  value={start ? dInput(start) : ''}
                  onChange={(e) => setStart(e.target.value ? new Date(e.target.value + 'T00:00:00') : null)}
                  className="mt-1 rounded-md border border-divider px-2 py-1 text-sm text-ink"
                />
              </label>
              <label className="flex flex-col text-[11px] font-bold text-gray-500">
                Até
                <input
                  type="date"
                  value={end ? dInput(end) : ''}
                  onChange={(e) => setEnd(e.target.value ? new Date(e.target.value + 'T23:59:59') : null)}
                  className="mt-1 rounded-md border border-divider px-2 py-1 text-sm text-ink"
                />
              </label>
            </div>
          )}
        </div>

        {/* Filtro: usuário */}
        {users.length > 0 && (
          <div className="px-6 pt-2">
            <div className="flex items-center gap-3 rounded-[15px] border bg-white px-4" style={{ borderColor: '#E0E0E0' }}>
              <User className="h-[18px] w-[18px]" style={{ color: COLOR_ACCENT }} />
              <select
                value={userId ?? ''}
                onChange={(e) => setUserId(e.target.value || null)}
                className="flex-1 bg-transparent py-3 text-[13px] font-bold focus:outline-none"
                style={{ color: COLOR_PRIMARY }}
              >
                <option value="">Todos os Usuários</option>
                {users.map((u) => {
                  const nome = (u.nome_completo ?? '').trim() || u.email || 'Usuário sem nome';
                  return (
                    <option key={u.id} value={u.id}>
                      {nome} ({u.tipo === 'admin' ? 'Admin' : 'Profissional'})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        )}

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }} />
            </div>
          ) : activities.length === 0 ? (
            <div className="flex flex-col items-center pt-20 text-center">
              <History className="h-16 w-16" style={{ color: `${COLOR_ACCENT}33` }} />
              <p className="mt-4 text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
                Nenhuma atividade encontrada
              </p>
            </div>
          ) : (
            <>
              {novas.length > 0 && (
                <>
                  <SectionLabel>Novas Atividades</SectionLabel>
                  <div className="mt-4 space-y-4">
                    {novas.map((a) => (
                      <ActivityCard key={a.id} act={a} onTap={() => onTap(a)} />
                    ))}
                  </div>
                  <div className="h-6" />
                </>
              )}

              {anteriores.length > 0 &&
                anterioresGrupos.map(([label, list], gi) => (
                  <div key={label} className={gi === 0 && novas.length > 0 ? '' : 'mt-6'}>
                    {gi === 0 && novas.length > 0 ? (
                      <SectionLabel>Anteriores</SectionLabel>
                    ) : (
                      <p
                        className="font-display text-sm font-bold tracking-[1px]"
                        style={{ color: `${COLOR_PRIMARY}66` }}
                      >
                        {label}
                      </p>
                    )}
                    <div className="mt-4 space-y-4">
                      {list.map((a) => (
                        <ActivityCard key={a.id} act={a} onTap={() => onTap(a)} />
                      ))}
                    </div>
                  </div>
                ))}
            </>
          )}
        </div>
      </div>

      {detail && <DetalheAtividade atividade={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
      {children}
    </p>
  );
}

function actorNome(act: DashboardAtividade): string | null {
  return (act.metadata?.ator_nome as string) ?? act.actorName ?? null;
}
function actorOrigem(act: DashboardAtividade): string {
  return (act.metadata?.origem as string) ?? (act.actorName ? '' : 'Sistema');
}

function ActivityCard({ act, onTap }: { act: DashboardAtividade; onTap: () => void }) {
  const cor = listColor(act.tipo);
  const nome = actorNome(act);
  const actor = nome ? `POR: ${nome.split(' ')[0].toUpperCase()}` : 'SISTEMA';
  return (
    <button
      onClick={onTap}
      className="relative block w-full rounded-[20px] bg-white p-4 text-left shadow-card transition-shadow hover:shadow-elev"
      style={{
        borderLeft: !act.isLida ? `4px solid ${COLOR_ACCENT}` : undefined,
        border: act.isLida ? '1px solid #E0E0E0' : undefined,
      }}
    >
      {!act.isLida && (
        <span className="absolute right-3 top-3 h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_ACCENT }} />
      )}
      <div className="flex items-start gap-4">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: `${cor}1A`, color: cor }}
        >
          {listIcon(act.tipo, 'h-5 w-5')}
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="font-display text-base font-bold"
            style={{ color: act.isLida ? `${COLOR_PRIMARY}99` : COLOR_PRIMARY }}
          >
            {act.titulo}
          </p>
          <p className="mt-1 line-clamp-2 text-[13px] leading-[1.4] text-gray-600">
            {activityDisplayDescription(act)}
          </p>
          <div className="mt-3 flex items-center justify-between">
            <span
              className="text-[11px] font-bold tracking-[0.5px]"
              style={{ color: `${COLOR_ACCENT}CC` }}
            >
              {fmtHora(act.criadoEm)} · {actor}
            </span>
            <ArrowRight className="h-3 w-3" style={{ color: `${COLOR_ACCENT}80` }} />
          </div>
        </div>
      </div>
    </button>
  );
}

function DetalheAtividade({ atividade, onClose }: { atividade: DashboardAtividade; onClose: () => void }) {
  const changes = extractChanges(atividade.metadata);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[6vh]" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-elev"
        style={{ backgroundColor: '#F6F4EF' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4">
          <button onClick={onClose} className="rounded-full p-1.5 transition-colors hover:bg-black/5" style={{ color: COLOR_PRIMARY }} aria-label="Voltar">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-base font-bold tracking-[1.2px]" style={{ color: COLOR_PRIMARY }}>
            Detalhes da Atividade
          </h3>
          <span className="w-9" />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* Card principal */}
          <div className="rounded-[24px] bg-white p-6 shadow-elev">
            <div className="flex items-start gap-4">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
              >
                {detailIcon(atividade.tipo, 'h-6 w-6')}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>
                  {atividade.titulo}
                </h4>
                <p className="text-xs font-medium text-gray-500">{fmtDataHora(atividade.criadoEm)}</p>
              </div>
            </div>

            <div className="my-6 border-t border-divider" />

            <InfoRow label="Responsável" value={actorNome(atividade) ?? 'Sistema'} />
            <div className="h-4" />
            <InfoRow label="Origem" value={actorOrigem(atividade) || '—'} />
            <div className="h-4" />
            <InfoRow label="Tipo" value={tipoLabel(atividade.tipo)} />

            <p className="mt-6 text-xs font-bold tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>
              Descrição
            </p>
            <p className="mt-2 text-[15px] leading-[1.5]" style={{ color: `${COLOR_PRIMARY}CC` }}>
              {activityDisplayDescription(atividade)}
            </p>
          </div>

          {/* Campos alterados */}
          {changes.length > 0 && (
            <div className="mt-6">
              <p className="mb-4 pl-1 text-xs font-bold tracking-[1.2px]" style={{ color: `${COLOR_PRIMARY}80` }}>
                Campos Alterados
              </p>
              <div className="space-y-3">
                {changes.map((c, i) => (
                  <div key={i} className="rounded-[20px] border bg-white p-5" style={{ borderColor: '#E0E0E0' }}>
                    <p className="text-sm font-bold" style={{ color: COLOR_PRIMARY }}>
                      {fieldLabel(c.field)}
                    </p>
                    <div className="mt-4 flex items-center">
                      <div className="flex-1">
                        <p className="text-[10px] font-bold tracking-[0.5px]" style={{ color: `${COLOR_ERROR}99` }}>
                          COMO ERA
                        </p>
                        <p className="mt-1 text-[13px] text-black/80">{c.old}</p>
                      </div>
                      <ArrowRight className="mx-2 h-4 w-4 shrink-0" style={{ color: `${COLOR_ACCENT}4D` }} />
                      <div className="flex-1">
                        <p className="text-[10px] font-bold tracking-[0.5px]" style={{ color: `${COLOR_PRIMARY}99` }}>
                          COMO FICOU
                        </p>
                        <p className="mt-1 text-[13px] font-semibold" style={{ color: COLOR_PRIMARY }}>
                          {c.new}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="h-4" />
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center">
      <span className="flex-[2] text-xs font-bold tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>
        {label}
      </span>
      <span className="flex-[3] text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>
        {value}
      </span>
    </div>
  );
}
