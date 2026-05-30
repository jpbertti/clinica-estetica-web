import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

type TipoFilter = 'todos' | 'profissional' | 'admin';
type StatusFilter = 'todos' | 'ativo' | 'inativo';

export default function AdminProfissionaisPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [list, setList] = useState<ProfessionalModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tipo, setTipo] = useState<TipoFilter>('todos');
  const [status, setStatus] = useState<StatusFilter>('todos');

  const load = async () => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setList(await professionalsRepo.list(clinicaAtivaId, false));
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar profissionais.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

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
        title="Profissionais"
        subtitle={`${list.length} ${list.length === 1 ? 'cadastrado' : 'cadastrados'}`}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/admin/profissionais/novo')}
          >
            Novo profissional
          </Button>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder="Buscar por nome ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="md:flex-1"
          />
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoFilter)}
            className="input-field md:w-44"
          >
            <option value="todos">Todos os tipos</option>
            <option value="profissional">Profissional</option>
            <option value="admin">Administrador</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className="input-field md:w-36"
          >
            <option value="todos">Todos status</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
          </select>
        </div>
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserCog className="h-10 w-10" />}
          title="Nenhum profissional encontrado"
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/profissionais/novo')}>
              Cadastrar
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
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = prof.tipo === 'admin' || prof.tipo === 'administrador';
  const isActive = prof.ativo !== false;

  const blockIfInactive = () => {
    if (!isActive) {
      toast.error('Profissional inativo — ative antes de vincular itens.');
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
            {isAdmin && <Badge tone="info">ADMIN</Badge>}
            {!isActive && <Badge tone="error">INATIVO</Badge>}
          </div>
          <p className="truncate text-xs text-ink-muted">{prof.cargo ?? '—'}</p>
          <p className="truncate text-xs text-ink-muted">{prof.email}</p>
        </div>
        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-full p-1.5 text-ink-muted hover:bg-bg"
            aria-label="Ações"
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
                  Editar dados
                </MenuItem>
                <MenuItem
                  icon={<Sparkles className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate('/admin/profissionais/vincular', { state: { professional: prof } });
                  }}
                >
                  Vincular serviços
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
                  Vincular pacotes
                </MenuItem>
                <MenuItem
                  icon={<CalendarClock className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(`/admin/profissionais/horarios-trabalho/${prof.id}`);
                  }}
                >
                  Horários de trabalho
                </MenuItem>
                <MenuItem
                  icon={<Utensils className="h-4 w-4" />}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(`/admin/profissionais/almoco/${prof.id}`);
                  }}
                >
                  Horário de almoço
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
                      toast.success(isActive ? 'Profissional inativado.' : 'Profissional ativado.');
                      onChanged();
                    } catch (e: any) {
                      toast.error(e?.message ?? 'Erro ao alterar status.');
                    }
                  }}
                >
                  {isActive ? 'Inativar' : 'Ativar'}
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-ink-muted">
        <span>Comissão: {prof.comissaoAgendamentosPercentual ?? 0}% / {prof.comissaoProdutosPercentual ?? 0}%</span>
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
