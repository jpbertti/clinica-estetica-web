import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, CheckCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardRepo, type DashboardAtividade } from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ActivityRow } from '@/components/common/ActivityRow';
import { Button } from '@/components/ui/Button';
import { Secao } from '@/features/relatorios/RelatorioUI';
import { PeriodFilter, buildRange, type PeriodKey } from '@/components/common/PeriodFilter';
import { useT, useI18n } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { horaMin } from '@/utils/format';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Historico = iconeSistema('historico');

interface AdminUser {
  id: string;
  nome_completo: string;
  tipo: string;
  email: string;
}

const EMPTY_USERS: AdminUser[] = [];
const POR_PAGINA = 100;
const EMPTY_ACTS: DashboardAtividade[] = [];


/** Nas novas (sem título de dia): só a hora se for hoje, senão "22 de nov · 03:04". */
const quandoNova = (iso: string, lang: string) => {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return horaMin(iso);
  return `${d.toLocaleDateString(lang, { day: 'numeric', month: 'short' }).replace(/\./g, '')} · ${horaMin(iso)}`;
};

export default function AdminAtividadesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState<PeriodKey>('todos');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [userId, setUserId] = useState<string>('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [limite, setLimite] = useState(POR_PAGINA);

  const { data: adminUsers = EMPTY_USERS } = useQuery({
    ...DE_APOIO,
    queryKey: ['admin', 'clinic-members', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => (await dashboardRepo.getClinicMembers(clinicaAtivaId as string)) as AdminUser[],
  });

  const range = useMemo(
    () => (periodo === 'todos' ? null : buildRange(periodo, customStart, customEnd)),
    [periodo, customStart, customEnd],
  );

  const activitiesKey = ['admin', 'atividades', clinicaAtivaId, range?.start.getTime(), range?.end.getTime(), userId, newestFirst, limite] as const;
  const { data: items = EMPTY_ACTS, isLoading: loading, isFetching } = useQuery({
    queryKey: activitiesKey,
    enabled: !!clinicaAtivaId,
    // Ao pedir mais, mantém a lista na tela enquanto carrega.
    placeholderData: keepPreviousData,
    queryFn: () =>
      dashboardRepo.getAllActivities(clinicaAtivaId as string, {
        start: range?.start,
        end: range?.end,
        userId: userId || undefined,
        newestFirst,
        limite,
      }),
  });

  const handleMarkRead = async (id: string) => {
    qc.setQueryData<DashboardAtividade[]>(activitiesKey, (old) =>
      (old ?? []).map((a) => (a.id === id ? { ...a, isLida: true } : a)),
    );
    try {
      await dashboardRepo.markActivityRead(id);
    } catch (e) {
      toast.error(humanizeError(e, t('notificacoes.markReadError')));
    } finally {
      qc.invalidateQueries({ queryKey: activitiesKey });
    }
  };

  const handleMarkAll = async () => {
    if (!clinicaAtivaId) return;
    qc.setQueryData<DashboardAtividade[]>(activitiesKey, (old) =>
      (old ?? []).map((a) => ({ ...a, isLida: true })),
    );
    try {
      await dashboardRepo.markAllActivitiesRead(clinicaAtivaId);
    } catch (e) {
      toast.error(humanizeError(e, t('notificacoes.markAllError')));
    } finally {
      qc.invalidateQueries({ queryKey: activitiesKey });
    }
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const anterioresAgrupadas = useMemo(() => {
    const map = new Map<string, DashboardAtividade[]>();
    for (const n of items) {
      if (!n.isLida) continue;
      const label = diaLabel(new Date(n.criadoEm), t, lang);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    }
    return Array.from(map.entries());
  }, [items, t, lang]);

  const filtrando = periodo !== 'todos' || !!userId;
  const quem = (a: DashboardAtividade) => (a.actorName ? t('admin.act.byWho', { nome: a.actorName }) : undefined);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/admin')}
        title={t('admin.act.title')}
        actions={
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={novas.length === 0}
            className="icon-btn disabled:opacity-40"
            aria-label={t('notificacoesUsuario.markAllRead')}
            title={t('notificacoesUsuario.markAllRead')}
          >
            <CheckCheck className="h-5 w-5" />
          </button>
        }
      />

      {/* Período, ordem e usuário, sem cartão em volta */}
      <div className="mb-8 space-y-3">
        <div className="flex items-center gap-2">
          <PeriodFilter
            value={periodo}
            onChange={setPeriodo}
            comTodos
            customStart={customStart}
            customEnd={customEnd}
            onCustomChange={(s, e) => { setCustomStart(s); setCustomEnd(e); }}
          />
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setNewestFirst((v) => !v)}
            className="icon-btn"
            aria-label={newestFirst ? t('admin.act.newest') : t('admin.act.oldest')}
            title={`${newestFirst ? t('admin.act.newest') : t('admin.act.oldest')} · ${t('admin.act.invertOrder')}`}
          >
            {newestFirst ? <ArrowDownWideNarrow className="h-5 w-5" /> : <ArrowUpNarrowWide className="h-5 w-5" />}
          </button>
        </div>
        {adminUsers.length > 1 && (
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="input-field"
            aria-label={t('admin.act.user')}
          >
            <option value="">{t('admin.act.allUsers')}</option>
            {adminUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {(u.nome_completo ?? '').trim() || u.email}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Historico />}
          title={t('admin.act.none')}
          description={filtrando ? t('admin.act.adjustFilters') : undefined}
        />
      ) : (
        <div className="flex flex-col gap-8">
          {novas.length > 0 && (
            <Secao eyebrow={t('admin.act.eyebrowNew')} titulo={t('admin.act.newActivities')}>
              <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {novas.map((a) => (
                  <ActivityRow
                    key={a.id}
                    a={a}
                    novo
                    quando={quandoNova(a.criadoEm, lang)}
                    apoio={quem(a)}
                    onClick={() => {
                      handleMarkRead(a.id);
                      navigate(`/admin/atividades/${a.id}`);
                    }}
                  />
                ))}
              </div>
            </Secao>
          )}
          {anterioresAgrupadas.map(([label, group]) => (
            <Secao key={label} eyebrow={t('notificacoes.sectionPrevious')} titulo={label}>
              <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {group.map((a) => (
                  <ActivityRow
                    key={a.id}
                    a={a}
                    quando={horaMin(a.criadoEm)}
                    apoio={quem(a)}
                    onClick={() => navigate(`/admin/atividades/${a.id}`)}
                  />
                ))}
              </div>
            </Secao>
          ))}
          {items.length >= limite && (
            <div className="flex justify-center">
              <Button variant="outline" loading={isFetching} onClick={() => setLimite((n) => n + POR_PAGINA)}>
                {t('comum.showMore')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "Hoje", "Ontem" ou "Sábado, 22 de novembro de 2026". */
function diaLabel(date: Date, t: (k: string) => string, lang: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() === today.getTime()) return t('data.today');
  if (d.getTime() === yest.getTime()) return t('data.yesterday');
  const s = d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
