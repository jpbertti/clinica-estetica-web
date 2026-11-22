import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CalendarClock,
  Check,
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
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const EMPTY_PROFS: ProfessionalModel[] = [];

type TipoFilter = 'todos' | 'profissional' | 'admin';
type StatusFilter = 'todos' | 'ativo' | 'inativo';

export default function AdminProfissionaisPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [search, setSearch] = useState('');
  const [tipo, setTipo] = useState<TipoFilter>('todos');
  const [status, setStatus] = useState<StatusFilter>('todos');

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
      if (tipo === 'profissional' && p.tipo !== 'profissional') return false;
      if (tipo === 'admin' && p.tipo !== 'admin' && p.tipo !== 'administrador') return false;
      const ativo = p.ativo !== false;
      if (status === 'ativo' && !ativo) return false;
      if (status === 'inativo' && ativo) return false;
      return true;
    });
  }, [list, search, tipo, status]);

  return (
    <div>
      <PageHeader
        title={t('nav.profissionais')}
        subtitle={`${list.length} ${list.length === 1 ? t('cli.registered1') : t('cli.registeredN')}`}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/admin/profissionais/novo')}
          >
            {t('profm.new')}
          </Button>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder={t('cli.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="md:flex-1"
          />
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoFilter)}
            className="input-field md:w-44"
          >
            <option value="todos">{t('profm.allTypes')}</option>
            <option value="profissional">{t('common.profissional')}</option>
            <option value="admin">{t('papel.admin')}</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className="input-field md:w-36"
          >
            <option value="todos">{t('prod.allStatus')}</option>
            <option value="ativo">{t('cli.active')}</option>
            <option value="inativo">{t('cli.inactive')}</option>
          </select>
        </div>
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserCog className="h-10 w-10" />}
          title={t('profm.none')}
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/profissionais/novo')}>
              {t('cli.register')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <ProfessionalCard key={p.id} prof={p} onChanged={load} />
          ))}
        </div>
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
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = prof.tipo === 'admin' || prof.tipo === 'administrador';
  const isActive = prof.ativo !== false;

  const blockIfInactive = () => {
    if (!isActive) {
      toast.error(t('profm.inactiveBlock'));
      return true;
    }
    return false;
  };

  return (
    <div
      className={cn(
        'relative rounded-2xl bg-white p-4 shadow-card',
        menuOpen && 'z-30'
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar src={prof.avatarUrl} name={prof.nomeCompleto} size={56} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate font-display text-base font-bold text-primary">
              {prof.nomeCompleto}
            </p>
            {isAdmin && <Badge tone="info">{t('profm.badgeAdmin')}</Badge>}
            {!isActive && <Badge tone="error">{t('cli.badgeInactive')}</Badge>}
          </div>
          <p className="truncate text-xs text-ink-muted">{prof.cargo ?? t('common.semCargo')}</p>
          <p className="truncate text-xs text-ink-muted">{prof.email}</p>
        </div>
        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-full p-1.5 text-ink-muted hover:bg-bg"
            aria-label={t('common.acoes')}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 z-50 mt-1 w-56 rounded-lg border border-divider bg-white py-1 shadow-elev">
                <MenuItem
                  icon={<Pencil className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/admin/profissionais/editar', { state: { professional: prof } });
                  }}
                >
                  {t('profm.editData')}
                </MenuItem>
                <MenuItem
                  icon={<Sparkles className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate('/admin/profissionais/vincular', { state: { professional: prof } });
                  }}
                >
                  {t('profm.linkServices')}
                </MenuItem>
                <MenuItem
                  icon={<Layers className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate(`/admin/profissionais/vincular-pacotes/${prof.id}`, {
                      state: { professional: prof },
                    });
                  }}
                >
                  {t('profm.linkPackages')}
                </MenuItem>
                <MenuItem
                  icon={<CalendarClock className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(`/admin/profissionais/horarios-trabalho/${prof.id}`);
                  }}
                >
                  {t('profm.workingHours')}
                </MenuItem>
                <MenuItem
                  icon={<Utensils className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(`/admin/profissionais/almoco/${prof.id}`);
                  }}
                >
                  {t('profm.lunchTime')}
                </MenuItem>
                <div className="my-1 border-t border-divider" />
                <MenuItem
                  icon={
                    isActive ? (
                      <X className="h-4 w-4 text-status-error" />
                    ) : (
                      <Check className="h-4 w-4 text-status-success" />
                    )
                  }
                  onClick={async () => {
                    setMenuOpen(false);
                    try {
                      await professionalsRepo.update(prof.id, { ativo: !isActive });
                      toast.success(isActive ? t('profm.inactivated') : t('profm.activated'));
                      onChanged();
                    } catch (e: any) {
                      toast.error(e?.message ?? t('srv.statusError'));
                    }
                  }}
                >
                  {isActive ? t('profm.inactivate') : t('profm.activate')}
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-ink-muted">
        <span>{t('common.comissao')}: {prof.comissaoAgendamentosPercentual ?? 0}% / {prof.comissaoProdutosPercentual ?? 0}%</span>
      </div>
    </div>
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
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-bg"
    >
      {icon}
      {children}
    </button>
  );
}
