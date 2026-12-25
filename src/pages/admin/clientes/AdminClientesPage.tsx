import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, FileSpreadsheet, PackageSearch } from 'lucide-react';
import { clientsRepo, type ClientWithStats } from '@/repositories/clients';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { dataBR, mascaraTelefone } from '@/utils/format';
import { FiltroChips, ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { useT } from '@/i18n';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioClientes = iconeSistema('vazio-clientes');

type FilterKey = 'todos' | 'ativos' | 'inativos' | 'novos';

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'todos', labelKey: 'comum.todos' },
  { key: 'ativos', labelKey: 'appCliente.active' },
  { key: 'inativos', labelKey: 'appCliente.inactive' },
  { key: 'novos', labelKey: 'appCliente.newest' },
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
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('navegacao.clientes')}
        actions={
          <>
            {/* Busca por lote (item 11.3, recall): só o admin */}
            {base === '/admin' && (
              <Button
                variant="outline"
                leftIcon={<PackageSearch className="h-4 w-4" />}
                onClick={() => navigate('/admin/clientes/lote')}
                aria-label={t('lote.button')}
              >
                <span className="hidden sm:inline">{t('lote.button')}</span>
              </Button>
            )}
            {/* Importar planilha (item 5.4): só o admin */}
            {base === '/admin' && (
              <Button
                variant="outline"
                leftIcon={<FileSpreadsheet className="h-4 w-4" />}
                onClick={() => navigate('/admin/clientes/importar')}
                aria-label={t('importarClientes.button')}
              >
                <span className="hidden sm:inline">{t('importarClientes.button')}</span>
              </Button>
            )}
            {/* Celular: só ícone */}
            <Button leftIcon={<Adicionar />} onClick={novo} className="sm:hidden" aria-label={t('appCliente.new')}>
              <span className="sr-only">{t('appCliente.new')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={novo} className="hidden sm:inline-flex">
              {t('appCliente.new')}
            </Button>
          </>
        }
      />

      {/* Busca + filtros, sem moldura */}
      <div className="mb-8 flex flex-col gap-4">
        <CampoBusca
          placeholder={t('appCliente.searchPlaceholder')}
          value={search}
          onChange={setSearch}
          aria-label={t('appCliente.searchPlaceholder')}
        />
        <FiltroChips opcoes={FILTERS.map((f) => ({ key: f.key, label: t(f.labelKey) }))} valor={filter} onChange={setFilter} />
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<VazioClientes />}
          title={t('appCliente.none')}
          description={search ? t('appCliente.tryOtherSearch') : t('appCliente.registerFirst')}
          action={
            !search ? (
              <Button leftIcon={<Adicionar />} onClick={novo}>
                {t('appCliente.register')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{filtroLabel}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {filtered.length === 1 ? t('appCliente.countOne') : t('appCliente.countMany', { n: filtered.length })}
          </h2>
          <ItemGrid>
            {filtered.slice(0, visiveis).map((c) => (
              <ItemCard
                key={c.id}
                onAbrir={() => navigate(`${base}/clientes/${c.id}`, { state: { daLista: true } })}
                midia={<Avatar src={c.avatarUrl} name={c.nomeCompleto} size={56} />}
                titulo={c.nomeCompleto}
                apagado={!c.ativo}
                selos={
                  <>
                    {isNewClient(c) && <Badge tone="warning">{t('appCliente.badgeNew')}</Badge>}
                    {!c.ativo && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
                  </>
                }
                rodape={
                  <>
                    <ItemDado
                      rotulo={t('appCliente.lastShort')}
                      valor={c.ultimoAgendamento ? dataBR(c.ultimoAgendamento) : t('appCliente.noVisits')}
                    />
                    {c.proximoAgendamento && (
                      <ItemDado rotulo={t('appCliente.nextShort')} valor={dataBR(c.proximoAgendamento)} />
                    )}
                    <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                  </>
                }
              >
                {c.telefone && <p className="num truncate">{mascaraTelefone(c.telefone)}</p>}
                {c.email && <p className="truncate">{c.email}</p>}
              </ItemCard>
            ))}
          </ItemGrid>
          {filtered.length > visiveis && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" onClick={() => setVisiveis((v) => v + POR_PAGINA)}>
                {t('comum.showMore')}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
