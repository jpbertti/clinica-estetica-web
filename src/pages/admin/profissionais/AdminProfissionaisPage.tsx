import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CalendarClock,
  Check,
  ChevronRight,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Sparkles,
  UserCog,
  Utensils,
  X,
} from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { FiltroChips, ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

const EMPTY_PROFS: ProfessionalModel[] = [];

type Filtro = 'todos' | 'ativos' | 'inativos' | 'admins';

export default function AdminProfissionaisPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');

  const { data: list = EMPTY_PROFS, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin', 'profissionais', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    // Inclui inativos: a gestão precisa ver/reativar contas removidas.
    queryFn: () => professionalsRepo.list(clinicaAtivaId as string, false, true),
  });
  const load = async () => { await refetch(); };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (q && !p.nomeCompleto.toLowerCase().includes(q) && !(p.email ?? '').toLowerCase().includes(q)) {
        return false;
      }
      const ativo = p.ativo !== false;
      if (filtro === 'ativos' && !ativo) return false;
      if (filtro === 'inativos' && ativo) return false;
      if (filtro === 'admins' && p.tipo !== 'admin' && p.tipo !== 'administrador') return false;
      return true;
    });
  }, [list, search, filtro]);

  const novo = () => navigate('/admin/profissionais/novo');
  const filtros: { key: Filtro; label: string }[] = [
    { key: 'todos', label: t('comum.todos') },
    { key: 'ativos', label: t('appCliente.active') },
    { key: 'inativos', label: t('appCliente.inactive') },
    { key: 'admins', label: t('profissionaisAdmin.admins') },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={t('navegacao.profissionais')}
        actions={
          <>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo} className="sm:hidden" aria-label={t('profissionaisAdmin.new')}>
              <span className="sr-only">{t('profissionaisAdmin.new')}</span>
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo} className="hidden sm:inline-flex">
              {t('profissionaisAdmin.new')}
            </Button>
          </>
        }
      />

      <div className="mb-8 flex flex-col gap-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('appCliente.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('appCliente.searchPlaceholder')}
          className="md:max-w-md"
        />
        <FiltroChips opcoes={filtros} valor={filtro} onChange={setFiltro} />
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserCog className="h-10 w-10" />}
          title={t('profissionaisAdmin.none')}
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={novo}>
              {t('appCliente.register')}
            </Button>
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{filtros.find((f) => f.key === filtro)!.label}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {filtered.length === 1 ? t('profissionaisAdmin.countOne') : t('profissionaisAdmin.countMany', { n: filtered.length })}
          </h2>
          <ItemGrid>
            {filtered.map((p) => (
              <ProfessionalCard key={p.id} prof={p} onChanged={load} />
            ))}
          </ItemGrid>
        </section>
      )}
    </div>
  );
}

function ProfessionalCard({
  prof,
  onChanged,
}: {
  prof: ProfessionalModel;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = prof.tipo === 'admin' || prof.tipo === 'administrador';
  const isActive = prof.ativo !== false;

  const blockIfInactive = () => {
    if (!isActive) {
      toast.error(t('profissionaisAdmin.inactiveBlock'));
      return true;
    }
    return false;
  };

  const editar = () => navigate('/admin/profissionais/editar', { state: { professional: prof } });

  return (
    <ItemCard
      onAbrir={editar}
      apagado={!isActive}
      midia={<Avatar src={prof.avatarUrl} name={prof.nomeCompleto} size={56} />}
      titulo={prof.nomeCompleto}
      selos={
        <>
          {isAdmin && <Badge tone="info">{t('profissionaisAdmin.badgeAdmin')}</Badge>}
          {!isActive && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
        </>
      }
      menu={
        <div className={cn('relative', menuOpen && 'z-30')}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="icon-btn"
            aria-label={t('comum.acoes')}
            aria-expanded={menuOpen}
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          {menuOpen && (
            <>
              <div role="presentation" className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 z-50 mt-1 w-56 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
                <MenuItem icon={<Pencil className="h-4 w-4" />} onClick={() => { setMenuOpen(false); editar(); }}>
                  {t('profissionaisAdmin.editData')}
                </MenuItem>
                <MenuItem
                  icon={<Sparkles className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate(`/admin/profissionais/vincular/${prof.id}`, { state: { professional: prof } });
                  }}
                >
                  {t('profissionaisAdmin.linkServices')}
                </MenuItem>
                <MenuItem
                  icon={<Layers className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate(`/admin/profissionais/vincular-pacotes/${prof.id}`, { state: { professional: prof } });
                  }}
                >
                  {t('profissionaisAdmin.linkPackages')}
                </MenuItem>
                <MenuItem
                  icon={<CalendarClock className="h-4 w-4" />}
                  onClick={() => { setMenuOpen(false); navigate(`/admin/profissionais/horarios-trabalho/${prof.id}`); }}
                >
                  {t('profissionaisAdmin.workingHours')}
                </MenuItem>
                <MenuItem
                  icon={<Utensils className="h-4 w-4" />}
                  onClick={() => { setMenuOpen(false); navigate(`/admin/profissionais/almoco/${prof.id}`); }}
                >
                  {t('profissionaisAdmin.lunchTime')}
                </MenuItem>
                <div className="my-1 border-t border-divider" />
                <MenuItem
                  icon={isActive ? <X className="h-4 w-4 text-status-error" /> : <Check className="h-4 w-4 text-status-success" />}
                  onClick={async () => {
                    setMenuOpen(false);
                    try {
                      // Desativa só nesta clínica (vínculo), não a conta da pessoa.
                      await professionalsRepo.update(prof.id, { ativo: !isActive }, clinicaAtivaId ?? undefined);
                      toast.success(isActive ? t('profissionaisAdmin.inactivated') : t('profissionaisAdmin.activated'));
                      onChanged();
                    } catch (e) {
                      toast.error(humanizeError(e, t('servicos.statusError')));
                    }
                  }}
                >
                  {isActive ? t('profissionaisAdmin.inactivate') : t('profissionaisAdmin.activate')}
                </MenuItem>
              </div>
            </>
          )}
        </div>
      }
      rodape={
        <>
          <div className="flex min-w-0 gap-6">
            <ItemDado rotulo={t('profissionaisAdmin.commServices')} valor={`${prof.comissaoAgendamentosPercentual ?? 0}%`} />
            <ItemDado rotulo={t('profissionaisAdmin.commProducts')} valor={`${prof.comissaoProdutosPercentual ?? 0}%`} />
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
        </>
      }
    >
      <p className="truncate">{prof.cargo || t('comum.semCargo')}</p>
      {prof.email && <p className="truncate">{prof.email}</p>}
    </ItemCard>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      type="button"
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-bg"
    >
      {icon}
      {children}
    </button>
  );
}
