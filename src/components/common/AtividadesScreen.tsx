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
import { dataHoraNumerica, dataLongaSemana, horaMin } from '@/utils/format';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';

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
    case 'agendamento': return t('centralAtividades.tipo.agendamento');
    case 'confirmacao': return t('centralAtividades.tipo.confirmacao');
    case 'reagendamento': return t('centralAtividades.tipo.reagendamento');
    case 'cancelamento': return t('centralAtividades.tipo.cancelamento');
    case 'cliente': return t('centralAtividades.tipo.cliente');
    case 'configuracao': return t('centralAtividades.tipo.configuracao');
    case 'profissional': return t('centralAtividades.tipo.profissional');
    case 'edicao': return t('centralAtividades.tipo.edicao');
    case 'status_change':
    case 'mudanca_status': return t('centralAtividades.tipo.status');
    case 'pagamento': return t('centralAtividades.tipo.pagamento');
    case 'venda': return t('centralAtividades.tipo.venda');
    case 'avaliacao': return t('centralAtividades.tipo.avaliacao');
    case 'ficha': return t('centralAtividades.tipo.ficha');
    case 'termo': return t('centralAtividades.tipo.termo');
    case 'foto': return t('centralAtividades.tipo.foto');
    case 'conclusao':
    case 'concluido': return t('centralAtividades.tipo.conclusao');
    default:
      return tipo
        ? tipo
            .split(/[_\s]+/)
            .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
            .join(' ')
        : t('centralAtividades.system');
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Hoje" / "Ontem" / data por extenso localizada. */
function fullDateLabel(iso: string, lang: string, t: TFunc): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yest = new Date(today.getTime() - 86400000);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return t('notificacoesUsuario.today');
  if (day.getTime() === yest.getTime()) return t('notificacoesUsuario.yesterday');
  return dataLongaSemana(d, lang);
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
    'Nome Completo': 'centralAtividades.field.nome', 'Valor Total': 'centralAtividades.field.valor', 'Preco': 'centralAtividades.field.preco',
    'Preco Promocional': 'centralAtividades.field.precoPromocional', 'Ativo': 'centralAtividades.field.statusAtivacao',
    'Cpf': 'centralAtividades.field.cpf', 'Rg': 'centralAtividades.field.rg', 'Data Nascimento': 'centralAtividades.field.dataNascimento',
    'Celular': 'centralAtividades.field.whatsapp', 'Email': 'centralAtividades.field.email', 'Cep': 'centralAtividades.field.cep', 'Endereco': 'centralAtividades.field.endereco',
    'Bairro': 'centralAtividades.field.bairro', 'Cidade': 'centralAtividades.field.cidade', 'Uf': 'centralAtividades.field.uf', 'Genero': 'centralAtividades.field.genero',
    'Profissao': 'centralAtividades.field.profissao', 'Observacoes': 'centralAtividades.field.observacoes',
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

  const load = useEvento((lim: number = limite) => {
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
  });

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
  }, [start, end, userId, newestFirst, load]);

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
    } catch (e) {
      captureError(e, { onde: 'atividades.marcarTodasLidas' });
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
            <button type="button" onClick={onClose} className="icon-btn" aria-label={t('comum.fechar')} title={t('comum.fechar')}>
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-2xl font-bold text-primary">{t('centralAtividades.activities')}</h2>
            <button
              type="button"
              onClick={() => setNewestFirst((v) => !v)}
              className="icon-btn"
              aria-label={newestFirst ? t('centralAtividades.newestFirst') : t('centralAtividades.oldestFirst')}
              title={newestFirst ? t('centralAtividades.newestFirst') : t('centralAtividades.oldestFirst')}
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
                {temPeriodo ? `${start ? fmtBR(start) : '…'} - ${end ? fmtBR(end) : '…'}` : t('centralAtividades.filterByPeriod')}
              </span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', showDate && 'rotate-180')} aria-hidden />
            </button>
            {temPeriodo && (
              <button
                type="button"
                onClick={() => { setStart(null); setEnd(null); setShowDate(false); }}
                className="icon-btn shrink-0"
                aria-label={t('centralAtividades.clearPeriod')}
                title={t('centralAtividades.clearPeriod')}
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
          {showDate && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-bg-card p-3 shadow-card">
              <label className="flex flex-col text-sm text-ink-muted">
                {t('centralAtividades.from')}
                <input
                  type="date"
                  value={start ? dInput(start) : ''}
                  onChange={(e) => setStart(e.target.value ? new Date(e.target.value + 'T00:00:00') : null)}
                  className="input-field mt-1"
                />
              </label>
              <label className="flex flex-col text-sm text-ink-muted">
                {t('centralAtividades.to')}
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
              aria-label={t('centralAtividades.allUsers')}
            >
              <option value="">{t('centralAtividades.allUsers')}</option>
              {users.map((u) => {
                const nome = (u.nome_completo ?? '').trim() || u.email || t('centralAtividades.noNameUser');
                return (
                  <option key={u.id} value={u.id}>
                    {nome} ({u.tipo === 'admin' ? t('centralAtividades.admin') : t('comum.profissional')})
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
            <EmptyState className="pt-16" icon={<History />} title={t('centralAtividades.noActivities')} />
          ) : (
            <div className="flex flex-col gap-6">
              {novas.length > 0 && (
                <GrupoAvisos
                  titulo={t('notificacoesUsuario.new')}
                  acao={
                    <button type="button" onClick={marcarTodas} className="link-action shrink-0 whitespace-nowrap text-sm">
                      {t('notificacoesUsuario.markAllRead')}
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
                    {t('comum.showMore')}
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
  return (act.metadata?.origem as string) ?? (act.actorName ? '' : t('centralAtividades.system'));
}

function ActivityRow({ act, onTap }: { act: DashboardAtividade; onTap: () => void }) {
  const t = useT();
  const nome = actorNome(act);
  const actor = nome ? `${t('centralAtividades.by')}${nome.split(' ')[0]}` : t('centralAtividades.system');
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
              {!act.isLida && <span className="sr-only">{t('centralAtividades.unread')}: </span>}
              {act.titulo}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{activityDisplayDescription(act)}</span>
          <span className="mt-1 block text-sm text-ink-muted">
            <span className="num">{horaMin(act.criadoEm)}</span> · {actor}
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
          <button type="button" onClick={onClose} className="icon-btn" aria-label={t('comum.voltar')} title={t('comum.voltar')}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-lg font-bold text-primary">{t('centralAtividades.detailTitle')}</h3>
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
                <p className="num text-sm text-ink-muted">{dataHoraNumerica(atividade.criadoEm, lang)}</p>
              </div>
            </div>
            <p className="mt-4 text-base text-ink">{activityDisplayDescription(atividade)}</p>
          </div>

          <section>
            <p className="eyebrow mb-2">{t('centralAtividades.eyebrowRecord')}</p>
            <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
              <InfoField label={t('centralAtividades.responsible')} value={actorNome(atividade) ?? t('centralAtividades.system')} />
              <InfoField label={t('notificacoesUsuario.type')} value={tipoLabel(atividade.tipo, t)} />
              <InfoField label={t('centralAtividades.origin')} value={actorOrigem(atividade, t) || t('comum.naoInformado')} />
            </dl>
          </section>

          {changes.length > 0 && (
            <section>
              <p className="eyebrow mb-2">{t('centralAtividades.changedFields')}</p>
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {changes.map((c, i) => (
                  <li key={i} className="px-4 py-3">
                    <p className="font-display text-lg font-bold leading-snug text-primary">{fieldLabel(c.field, t)}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="eyebrow-sm">{t('centralAtividades.wasBefore')}</p>
                        <p className="break-words text-ink-muted line-through">{c.old}</p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="eyebrow-sm">{t('centralAtividades.wasAfter')}</p>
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
