import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, RotateCcw, Search, UserPlus } from 'lucide-react';
import { clientsRepo, type ClientWithStats } from '@/repositories/clients';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { dateBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type FilterKey = 'todos' | 'ativos' | 'inativos' | 'novos';

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'todos', labelKey: 'common.todos' },
  { key: 'ativos', labelKey: 'cli.active' },
  { key: 'inativos', labelKey: 'cli.inactive' },
  { key: 'novos', labelKey: 'cli.newest' },
];

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
const EMPTY_CLIENTS: ClientWithStats[] = [];

export default function AdminClientesPage() {
  const navigate = useNavigate();
  const t = useT();
  const profBack = useProfBack();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('todos');

  const { data = EMPTY_CLIENTS, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin', 'clientes', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => clientsRepo.listWithStats(clinicaAtivaId as string),
  });
  const load = () => { refetch(); };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return data.filter((c) => {
      if (q) {
        const matchesQ =
          c.nomeCompleto.toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q);
        if (!matchesQ) return false;
      }
      if (filter === 'ativos' && !c.ativo) return false;
      if (filter === 'inativos' && c.ativo) return false;
      if (filter === 'novos') {
        const criado = c.criadoEm ? new Date(c.criadoEm).getTime() : 0;
        const isRecent = now - criado < THIRTY_DAYS;
        if (!isRecent || c.temConcluido) return false;
      }
      return true;
    });
  }, [data, search, filter]);

  const isNewClient = (c: ClientWithStats) => {
    const criado = c.criadoEm ? new Date(c.criadoEm).getTime() : 0;
    return Date.now() - criado < THIRTY_DAYS && !c.temConcluido;
  };

  return (
    <div>
      <PageHeader
        back={profBack}
        title={t('nav.clientes')}
        subtitle={`${data.length} ${data.length === 1 ? t('cli.registered1') : t('cli.registeredN')}`}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/clientes/novo`)}>
            {t('cli.new')}
          </Button>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[220px]">
            <Input
              leftIcon={<Search className="h-4 w-4" />}
              placeholder={t('cli.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            onClick={load}
            className="rounded-lg border border-divider bg-white p-3 text-primary hover:bg-bg"
            title={t('common.recarregar')}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                filter === f.key
                  ? 'bg-primary text-white shadow-card'
                  : 'bg-bg text-ink hover:bg-soft-green'
              )}
            >
              {t(f.labelKey)}
            </button>
          ))}
        </div>
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserPlus className="h-10 w-10" />}
          title={t('cli.none')}
          description={search ? t('cli.tryOtherSearch') : t('cli.registerFirst')}
          action={
            !search ? (
              <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/clientes/novo`)}>
                {t('cli.register')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => navigate(`${base}/clientes/${c.id}`)}
              className="flex items-center gap-4 rounded-2xl bg-white p-4 text-left shadow-card transition hover:bg-bg"
            >
              <Avatar src={c.avatarUrl} name={c.nomeCompleto} size={56} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-display text-base font-bold text-primary">
                    {c.nomeCompleto}
                  </p>
                  {isNewClient(c) && <Badge tone="warning">{t('cli.badgeNew')}</Badge>}
                  {!c.ativo && <Badge tone="error">{t('cli.badgeInactive')}</Badge>}
                </div>
                <p className="truncate text-xs text-ink-muted">{c.email ?? '—'}</p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {c.ultimoAgendamento
                    ? `${t('cli.lastService')} ${dateBR(c.ultimoAgendamento)}`
                    : t('cli.noAppointments')}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
