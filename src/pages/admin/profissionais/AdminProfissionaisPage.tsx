import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Check,
  ChevronRight,
  MoreVertical,
  X,
} from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { FiltroChips, ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { useT } from '@/i18n';
import { VoceAtende } from '@/features/equipe/VoceAtende';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { atualizarTelas } from '@/lib/queryClient';
import { humanizeError } from '@/lib/errors';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { MenuSuspenso } from '@/components/ui/MenuSuspenso';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
// No menu dos 3 pontos os ícones ficam no tamanho de menu (20px), perto do texto.
const Lapis = iconeSistema('lapis', { tamanho: 'menu' });
const Brilho = iconeSistema('brilho', { tamanho: 'menu' });
const Pacotes = iconeSistema('vazio-pacotes', { tamanho: 'menu' });
const HorarioTrabalho = iconeSistema('horario-trabalho', { tamanho: 'menu' });
const HorarioAlmoco = iconeSistema('horario-almoco', { tamanho: 'menu' });
const Equipe = iconeSistema('equipe', { tamanho: 'menu' });
const VazioProfissionais = iconeSistema('vazio-profissionais');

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
            <Button leftIcon={<Adicionar />} onClick={novo} className="sm:hidden" aria-label={t('profissionaisAdmin.new')}>
              <span className="sr-only">{t('profissionaisAdmin.new')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={novo} className="hidden sm:inline-flex">
              {t('profissionaisAdmin.new')}
            </Button>
          </>
        }
      />

      <VoceAtende />

      <div className="mb-8 flex flex-col gap-4">
        <CampoBusca
          placeholder={t('appCliente.searchPlaceholder')}
          value={search}
          onChange={setSearch}
          aria-label={t('appCliente.searchPlaceholder')}
        />
        <FiltroChips opcoes={filtros} valor={filtro} onChange={setFiltro} />
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<VazioProfissionais />}
          title={t('profissionaisAdmin.none')}
          action={
            <Button leftIcon={<Adicionar />} onClick={novo}>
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
  const botaoMenuRef = useRef<HTMLButtonElement>(null);
  const fecharMenu = useCallback(() => setMenuOpen(false), []);
  const isAdmin = prof.tipo === 'admin' || prof.tipo === 'administrador';
  const isActive = prof.ativo !== false;

  const blockIfInactive = () => {
    if (!isActive) {
      toast.error(t('profissionaisAdmin.inactiveBlock'));
      return true;
    }
    return false;
  };

  // Admin que atende: entra na agenda e na página da clínica (T-52).
  const alternarAtende = async () => {
    if (blockIfInactive() || !clinicaAtivaId) return;
    if (prof.atende) {
      const ok = await confirmar({
        title: t('profissionaisAdmin.pararTitulo', { nome: prof.nomeCompleto }),
        message: t('profissionaisAdmin.pararTexto'),
        confirmLabel: t('profissionaisAdmin.pararDeAtender'),
      });
      if (!ok) return;
    }
    try {
      await professionalsRepo.definirAtende(prof.id, clinicaAtivaId, !prof.atende);
      toast.success(t(prof.atende ? 'profissionaisAdmin.naoAtende' : 'profissionaisAdmin.agoraAtende'));
      void atualizarTelas();
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, t('servicos.statusError')));
    }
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
          {isAdmin && prof.atende && <Badge tone="success">{t('profissionaisAdmin.badgeAtende')}</Badge>}
          {!isActive && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
        </>
      }
      menu={
        <div>
          <button
            ref={botaoMenuRef}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="icon-btn"
            aria-label={t('comum.acoes')}
            aria-expanded={menuOpen}
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          <MenuSuspenso aberto={menuOpen} ancoraRef={botaoMenuRef} onFechar={fecharMenu}>
                <MenuItem icon={<Lapis />} onClick={() => { setMenuOpen(false); editar(); }}>
                  {t('profissionaisAdmin.editData')}
                </MenuItem>
                <MenuItem
                  icon={<Brilho />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate(`/admin/profissionais/vincular/${prof.id}`, { state: { professional: prof } });
                  }}
                >
                  {t('profissionaisAdmin.linkServices')}
                </MenuItem>
                <MenuItem
                  icon={<Pacotes />}
                  onClick={() => {
                    setMenuOpen(false);
                    if (blockIfInactive()) return;
                    navigate(`/admin/profissionais/vincular-pacotes/${prof.id}`, { state: { professional: prof } });
                  }}
                >
                  {t('profissionaisAdmin.linkPackages')}
                </MenuItem>
                <MenuItem
                  icon={<HorarioTrabalho />}
                  onClick={() => { setMenuOpen(false); navigate(`/admin/profissionais/horarios-trabalho/${prof.id}`); }}
                >
                  {t('profissionaisAdmin.workingHours')}
                </MenuItem>
                <MenuItem
                  icon={<HorarioAlmoco />}
                  onClick={() => { setMenuOpen(false); navigate(`/admin/profissionais/almoco/${prof.id}`); }}
                >
                  {t('profissionaisAdmin.lunchTime')}
                </MenuItem>
                {isAdmin && (
                  <MenuItem icon={<Equipe />} onClick={() => { setMenuOpen(false); void alternarAtende(); }}>
                    {prof.atende ? t('profissionaisAdmin.pararDeAtender') : t('profissionaisAdmin.passarAAtender')}
                  </MenuItem>
                )}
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
          </MenuSuspenso>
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
