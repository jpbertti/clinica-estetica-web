import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';

type TFunc = (key: string) => string;

/* ===== ícone + cor por tipo (lista) ===== */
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

/** Cor do círculo do ícone: verde (agenda), vermelho (cancelamento), dourado (o resto). */
function listTone(tipo: string): string {
  switch (tipo) {
    case 'agendamento':
    case 'confirmacao':
      return 'bg-soft-green text-primary';
    case 'cancelamento':
      return 'bg-status-error-light text-status-error';
    default:
      return 'bg-soft-gold text-accent';
  }
}

/* ===== ícone (detalhe): o mesmo da lista, com alguns tipos a mais ===== */
function detailIcon(tipo: string, className: string) {
  switch (tipo) {
    case 'cliente':
      return <User className={className} />;
    case 'configuracao':
      return <Settings className={className} />;
    case 'profissional':
      return <Briefcase className={className} />;
    default:
      return listIcon(tipo, className);
  }
}

function tipoLabel(tipo: string, t: TFunc): string {
  switch (tipo) {
    case 'agendamento': return t('nb.tipo.agendamento');
    case 'confirmacao': return t('nb.tipo.confirmacao');
    case 'reagendamento': return t('nb.tipo.reagendamento');
    case 'cancelamento': return t('nb.tipo.cancelamento');
    case 'cliente': return t('nb.tipo.cliente');
    case 'configuracao': return t('nb.tipo.configuracao');
    case 'profissional': return t('nb.tipo.profissional');
    case 'edicao': return t('nb.tipo.edicao');
    case 'status_change':
    case 'mudanca_status': return t('nb.tipo.status');
    case 'pagamento': return t('nb.tipo.pagamento');
    case 'venda': return t('nb.tipo.venda');
    case 'avaliacao': return t('nb.tipo.avaliacao');
    case 'ficha': return t('nb.tipo.ficha');
    case 'termo': return t('nb.tipo.termo');
    case 'foto': return t('nb.tipo.foto');
    case 'conclusao':
    case 'concluido': return t('nb.tipo.conclusao');
    default:
      return tipo
        ? tipo
            .split(/[_\s]+/)
            .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
            .join(' ')
        : t('nb.system');
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmtHora = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtDataHora = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));

/** "Hoje" / "Ontem" / data por extenso localizada. */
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

const dInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtBR = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`;

/** Rótulos legíveis de campos. */
function fieldLabel(field: string, t: TFunc): string {
  const formatted = field
    .split('_')
    .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
    .join(' ');
  const map: Record<string, string> = {
    'Nome Completo': 'nb.field.nome', 'Valor Total': 'nb.field.valor', 'Preco': 'nb.field.preco',
    'Preco Promocional': 'nb.field.precoPromocional', 'Ativo': 'nb.field.statusAtivacao',
    'Cpf': 'nb.field.cpf', 'Rg': 'nb.field.rg', 'Data Nascimento': 'nb.field.dataNascimento',
    'Celular': 'nb.field.whatsapp', 'Email': 'nb.field.email', 'Cep': 'nb.field.cep', 'Endereco': 'nb.field.endereco',
    'Bairro': 'nb.field.bairro', 'Cidade': 'nb.field.cidade', 'Uf': 'nb.field.uf', 'Genero': 'nb.field.genero',
    'Profissao': 'nb.field.profissao', 'Observacoes': 'nb.field.observacoes',
  };
  const key = map[formatted];
  return key ? t(key) : formatted;
}

type ChangeItem = { field: string; old: string; new: string };
function extractChanges(metadata?: Record<string, unknown> | null): ChangeItem[] {
  if (!metadata) return [];
  const raw: unknown = metadata['changes'] ?? metadata['alteracoes'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown) => {
      if (!item || typeof item !== 'object') return null;
      const c = item as Record<string, unknown>;
      const oldV = c.old ?? c.antigo ?? c.de ?? '-';
      const newV = c.new ?? c.novo ?? c.para ?? '-';
      if (String(oldV) === String(newV)) return null;
      return { field: String(c.field ?? c.campo ?? 'Campo'), old: String(oldV), new: String(newV) };
    })
    .filter(Boolean) as ChangeItem[];
}

/**
 * Tela de Atividades da clínica (lê `dashboard_atividades`). Abre pela central de
 * avisos do admin, na aba Atividades. `tabs` e `instant` como no UserNotificationsModal.
 */
export function AtividadesScreen({
  clinicaId,
  onClose,
  tabs,
  instant,
}: {
  clinicaId: string;
  onClose: () => void;
  tabs?: ReactNode;
  instant?: boolean;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [activities, setActivities] = useState<DashboardAtividade[]>([]);
  const [loading, setLoading] = useState(true);
  const [newestFirst, setNewestFirst] = useState(true);
  const [limite, setLimite] = useState(100);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [showDate, setShowDate] = useState(false);
  const [users, setUsers] = useState<Array<{ id: string; nome_completo: string; tipo: string; email: string }>>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DashboardAtividade | null>(null);

  const load = (lim = limite) => {
    setLoading(true);
    dashboardRepo
      .getAllActivities(clinicaId, {
        start: start ?? undefined,
        end: end ?? undefined,
        userId: userId ?? undefined,
        newestFirst,
        limite: lim,
      })
      .then(setActivities)
      .catch(() => setActivities([]))
      .finally(() => setLoading(false));
  };

  /** Traz mais 100 sem trocar a lista pelo carregamento. */
  const mostrarMais = () => {
    const lim = limite + 100;
    setLimite(lim);
    setCarregandoMais(true);
    dashboardRepo
      .getAllActivities(clinicaId, {
        start: start ?? undefined,
        end: end ?? undefined,
        userId: userId ?? undefined,
        newestFirst,
        limite: lim,
      })
      .then(setActivities)
      .catch(() => {})
      .finally(() => setCarregandoMais(false));
  };

  useEffect(() => {
    dashboardRepo.getClinicMembers(clinicaId).then(setUsers).catch(() => {});
  }, [clinicaId]);

  useEffect(() => {
    setLimite(100);
    load(100);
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
      const k = fullDateLabel(a.criadoEm, lang, t);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(a);
    }
    return Array.from(m.entries());
  }, [anteriores, lang, t]);

  const onTap = (a: DashboardAtividade) => {
    if (!a.isLida) marcarComoLida(a.id);
    setDetail({ ...a, isLida: true });
  };

  const temPeriodo = !!(start || end);

  return (
    <div className={cn('modal-overlay', instant && '!animate-none')}>
      <div className={cn('modal-panel max-w-lg bg-bg', instant && '!animate-none')}>
        {/* Cabeçalho: fechar, título e ordem */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-between">
            <button type="button" onClick={onClose} className="icon-btn" aria-label={t('common.fechar')} title={t('common.fechar')}>
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-2xl font-bold text-primary">{t('nb.activities')}</h2>
            <button
              type="button"
              onClick={() => setNewestFirst((v) => !v)}
              className="icon-btn"
              aria-label={newestFirst ? t('nb.newestFirst') : t('nb.oldestFirst')}
              title={newestFirst ? t('nb.newestFirst') : t('nb.oldestFirst')}
            >
              <ArrowUpDown className="h-5 w-5" />
            </button>
          </div>
          {tabs && <div className="mt-3">{tabs}</div>}
        </div>

        {/* Filtros: período e pessoa */}
        <div className="flex flex-col gap-2 px-6 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDate((v) => !v)}
              aria-expanded={showDate}
              className={cn(
                'flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border bg-bg-card px-3 text-left text-sm font-semibold',
                temPeriodo ? 'border-primary text-primary' : 'border-divider text-ink-muted',
              )}
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-accent" aria-hidden />
              <span className="num min-w-0 flex-1 truncate">
                {temPeriodo ? `${start ? fmtBR(start) : '…'} - ${end ? fmtBR(end) : '…'}` : t('nb.filterByPeriod')}
              </span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', showDate && 'rotate-180')} aria-hidden />
            </button>
            {temPeriodo && (
              <button
                type="button"
                onClick={() => { setStart(null); setEnd(null); setShowDate(false); }}
                className="icon-btn shrink-0"
                aria-label={t('nb.clearPeriod')}
                title={t('nb.clearPeriod')}
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
          {showDate && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-bg-card p-3 shadow-card">
              <label className="flex flex-col text-sm text-ink-muted">
                {t('nb.from')}
                <input
                  type="date"
                  value={start ? dInput(start) : ''}
                  onChange={(e) => setStart(e.target.value ? new Date(e.target.value + 'T00:00:00') : null)}
                  className="input-field mt-1"
                />
              </label>
              <label className="flex flex-col text-sm text-ink-muted">
                {t('nb.to')}
                <input
                  type="date"
                  value={end ? dInput(end) : ''}
                  onChange={(e) => setEnd(e.target.value ? new Date(e.target.value + 'T23:59:59') : null)}
                  className="input-field mt-1"
                />
              </label>
            </div>
          )}
          {users.length > 0 && (
            <select
              value={userId ?? ''}
              onChange={(e) => setUserId(e.target.value || null)}
              className="input-field"
              aria-label={t('nb.allUsers')}
            >
              <option value="">{t('nb.allUsers')}</option>
              {users.map((u) => {
                const nome = (u.nome_completo ?? '').trim() || u.email || t('nb.noNameUser');
                return (
                  <option key={u.id} value={u.id}>
                    {nome} ({u.tipo === 'admin' ? t('nb.admin') : t('common.profissional')})
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex justify-center py-20">
              <Spinner size="md" />
            </div>
          ) : activities.length === 0 ? (
            <EmptyState className="pt-16" icon={<History />} title={t('nb.noActivities')} />
          ) : (
            <div className="flex flex-col gap-6">
              {novas.length > 0 && (
                <GrupoAvisos
                  titulo={t('un.new')}
                  acao={
                    <button type="button" onClick={marcarTodas} className="link-action shrink-0 whitespace-nowrap text-sm">
                      {t('un.markAllRead')}
                    </button>
                  }
                >
                  {novas.map((a) => <ActivityRow key={a.id} act={a} onTap={() => onTap(a)} />)}
                </GrupoAvisos>
              )}
              {anterioresGrupos.map(([label, list]) => (
                <GrupoAvisos key={label} titulo={label}>
                  {list.map((a) => <ActivityRow key={a.id} act={a} onTap={() => onTap(a)} />)}
                </GrupoAvisos>
              ))}
              {activities.length >= limite && (
                <div className="flex justify-center">
                  <Button variant="outline" loading={carregandoMais} onClick={mostrarMais}>
                    {t('common.showMore')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {detail && <DetalheAtividade atividade={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

/** Grupo da lista: sobretítulo (Novas, Hoje, Ontem, data) e as linhas num cartão único. */
function GrupoAvisos({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="eyebrow">{titulo.charAt(0).toLocaleUpperCase() + titulo.slice(1)}</p>
        {acao}
      </div>
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">{children}</ul>
    </section>
  );
}

function actorNome(act: DashboardAtividade): string | null {
  return (act.metadata?.ator_nome as string) ?? act.actorName ?? null;
}
function actorOrigem(act: DashboardAtividade, t: TFunc): string {
  return (act.metadata?.origem as string) ?? (act.actorName ? '' : t('nb.system'));
}

function ActivityRow({ act, onTap }: { act: DashboardAtividade; onTap: () => void }) {
  const t = useT();
  const nome = actorNome(act);
  const actor = nome ? `${t('nb.by')}${nome.split(' ')[0]}` : t('nb.system');
  return (
    <li>
      <button type="button" onClick={onTap} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-bg">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', listTone(act.tipo))} aria-hidden>
          {listIcon(act.tipo, 'h-5 w-5')}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {!act.isLida && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />}
            <span className="min-w-0 font-display font-bold leading-snug text-primary">
              {!act.isLida && <span className="sr-only">{t('nb.unread')}: </span>}
              {act.titulo}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{activityDisplayDescription(act)}</span>
          <span className="mt-1 block text-sm text-ink-muted">
            <span className="num">{fmtHora(act.criadoEm)}</span> · {actor}
          </span>
        </span>
        <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-accent" aria-hidden />
      </button>
    </li>
  );
}

function DetalheAtividade({ atividade, onClose }: { atividade: DashboardAtividade; onClose: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const changes = extractChanges(atividade.metadata);
  return (
    <div role="presentation" className="modal-overlay z-[60]" onClick={onClose}>
      <div role="presentation" className="modal-panel max-w-lg bg-bg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-4">
          <button type="button" onClick={onClose} className="icon-btn" aria-label={t('common.voltar')} title={t('common.voltar')}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-lg font-bold text-primary">{t('nb.detailTitle')}</h3>
          <span className="w-10" />
        </div>

        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
          {/* Cartão principal: ícone, título, data e descrição */}
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="flex items-start gap-3">
              <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-full', listTone(atividade.tipo))} aria-hidden>
                {detailIcon(atividade.tipo, 'h-6 w-6')}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-xl font-bold text-primary">{atividade.titulo}</h4>
                <p className="num text-sm text-ink-muted">{fmtDataHora(atividade.criadoEm, lang)}</p>
              </div>
            </div>
            <p className="mt-4 text-base text-ink">{activityDisplayDescription(atividade)}</p>
          </div>

          <section>
            <p className="eyebrow mb-2">{t('nb.eyebrowRecord')}</p>
            <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
              <InfoField label={t('nb.responsible')} value={actorNome(atividade) ?? t('nb.system')} />
              <InfoField label={t('un.type')} value={tipoLabel(atividade.tipo, t)} />
              <InfoField label={t('nb.origin')} value={actorOrigem(atividade, t) || t('common.naoInformado')} />
            </dl>
          </section>

          {changes.length > 0 && (
            <section>
              <p className="eyebrow mb-2">{t('nb.changedFields')}</p>
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {changes.map((c, i) => (
                  <li key={i} className="px-4 py-3">
                    <p className="font-display text-lg font-bold leading-snug text-primary">{fieldLabel(c.field, t)}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="eyebrow-sm">{t('nb.wasBefore')}</p>
                        <p className="break-words text-ink-muted line-through">{c.old}</p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="eyebrow-sm">{t('nb.wasAfter')}</p>
                        <p className="break-words font-semibold text-ink">{c.new}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="break-words text-ink">{value}</dd>
    </div>
  );
}
