import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, Search, UserPlus } from 'lucide-react';
import { clientsRepo, type ClientWithStats } from '@/repositories/clients';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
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

const POR_PAGINA = 50;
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
  // Renderiza a lista aos poucos: 50 por vez (clínicas grandes têm milhares).
  const [visiveis, setVisiveis] = useState(POR_PAGINA);
  useEffect(() => setVisiveis(POR_PAGINA), [search, filter, clinicaAtivaId]);

  const { data = EMPTY_CLIENTS, isLoading: loading } = useQuery({
    queryKey: ['admin', 'clientes', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => clientsRepo.listWithStats(clinicaAtivaId as string),
  });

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

  const novo = () => navigate(`${base}/clientes/novo`);
  const filtroLabel = t(FILTERS.find((f) => f.key === filter)!.labelKey);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={profBack}
        title={t('nav.clientes')}
        actions={
          <>
            {/* Celular: só ícone */}
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo} className="sm:hidden" aria-label={t('cli.new')}>
              <span className="sr-only">{t('cli.new')}</span>
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo} className="hidden sm:inline-flex">
              {t('cli.new')}
            </Button>
          </>
        }
      />

      {/* Busca + filtros, sem moldura */}
      <div className="mb-8 flex flex-col gap-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('cli.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('cli.searchPlaceholder')}
        />
        <div className="no-scrollbar fade-x -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                'press h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
                filter === f.key
                  ? 'border-primary bg-primary text-white'
                  : 'border-divider bg-bg-card text-ink hover:border-primary/40'
              )}
            >
              {t(f.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserPlus className="h-10 w-10" />}
          title={t('cli.none')}
          description={search ? t('cli.tryOtherSearch') : t('cli.registerFirst')}
          action={
            !search ? (
              <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo}>
                {t('cli.register')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{filtroLabel}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {filtered.length === 1 ? t('cli.countOne') : t('cli.countMany', { n: filtered.length })}
          </h2>
          <ul className="anim-stagger divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {filtered.slice(0, visiveis).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => navigate(`${base}/clientes/${c.id}`)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                >
                  <Avatar src={c.avatarUrl} name={c.nomeCompleto} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-base font-semibold text-primary">{c.nomeCompleto}</p>
                      {isNewClient(c) && <Badge tone="warning">{t('cli.badgeNew')}</Badge>}
                      {!c.ativo && <Badge tone="error">{t('cli.badgeInactive')}</Badge>}
                    </div>
                    <p className="truncate text-sm text-ink-muted">
                      {c.ultimoAgendamento ? (
                        <>
                          {t('cli.lastShort')} <span className="num">{dateBR(c.ultimoAgendamento)}</span>
                        </>
                      ) : (
                        t('cli.noAppointments')
                      )}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {filtered.length > visiveis && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" onClick={() => setVisiveis((v) => v + POR_PAGINA)}>
                {t('common.showMore')}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
