import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Layers } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Toggle } from '@/components/ui/Toggle';
import { FiltroChips, ItemCard, ItemDado, ItemGrid, ItemMiniatura } from '@/components/common/ItemCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { CategoryIcon } from '@/lib/categoryIcon';
import { Tabs } from '@/components/ui/Tabs';
import { humanizeError } from '@/lib/errors';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { CategoriaFormModal, type Categoria } from '@/components/admin/CategoriaFormModal';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioPacotes = iconeSistema('vazio-pacotes');
const VazioProcedimentos = iconeSistema('vazio-procedimentos');
const VazioCategorias = iconeSistema('vazio-categorias');
const Brilho = iconeSistema('brilho');
const Excluir = iconeSistema('excluir');

type Tab = 'categorias' | 'procedimentos' | 'pacotes';


const EMPTY_CATEGORIAS: Categoria[] = [];
const EMPTY_SERVICOS: ServiceModel[] = [];
const EMPTY_PACOTES: PacoteTemplateModel[] = [];

export default function AdminServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  // ?aba=pacotes ou ?aba=categorias abre direto na aba (volta do formulário de pacote).
  const [searchParams] = useSearchParams();
  const abaInicial = searchParams.get('aba');
  const [tab, setTab] = useState<Tab>(abaInicial === 'pacotes' || abaInicial === 'categorias' ? abaInicial : 'procedimentos');
  const [search, setSearch] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('');

  const [editCategoria, setEditCategoria] = useState<Categoria | null>(null);
  const [newCategoriaOpen, setNewCategoriaOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'cat' | 'svc' | 'pkg'; id: string; name: string } | null>(null);

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin', 'servicos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const [cats, svcs, pkgs] = await Promise.all([
        servicesRepo.listCategories(cId),
        servicesRepo.listAll(cId),
        packagesRepo.listTemplates(cId, false),
      ]);
      return {
        categorias: cats.map((c) => ({ id: c.id, nome: c.nome, iconeUrl: c.iconeUrl })) as Categoria[],
        servicos: svcs,
        pacotes: pkgs,
      };
    },
  });
  const categorias = data?.categorias ?? EMPTY_CATEGORIAS;
  const servicos = data?.servicos ?? EMPTY_SERVICOS;
  const pacotes = data?.pacotes ?? EMPTY_PACOTES;
  const load = async () => { await refetch(); };

  const procedimentosFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase();
    return servicos.filter((s) => {
      if (q && !s.nome.toLowerCase().includes(q)) return false;
      if (categoriaFilter && s.categoriaId !== categoriaFilter) return false;
      return true;
    });
  }, [servicos, search, categoriaFilter]);

  const pacotesFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pacotes.filter((p) => {
      if (q && !p.titulo.toLowerCase().includes(q) && !(p.descricao ?? '').toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [pacotes, search]);

  const [deleting, setDeleting] = useState(false);
  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'cat') {
        await servicesRepo.removeCategory(deleteTarget.id);
        toast.success(t('servicos.catRemoved'));
      } else if (deleteTarget.kind === 'svc') {
        await servicesRepo.remove(deleteTarget.id);
        toast.success(t('servicos.procRemoved'));
      } else {
        // pacote: soft via update ativo=false (Flutter mostra exclusão definitiva via repo)
        await packagesRepo.updateTemplate(deleteTarget.id, { ativo: false });
        toast.success(t('servicos.pkgDeactivated'));
      }
      await load();
    } catch (e) {
      // Fecha o diálogo SEMPRE para que o toast de erro fique visível —
      // sem isso a modal ficava sobreposta ao toast e parecia que o botão
      // "Remover" não fazia nada.
      toast.error(humanizeError(e, t('servicos.removeFail')));
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  };

  const novo = () =>
    tab === 'procedimentos'
      ? navigate('/admin/servicos/novo')
      : tab === 'pacotes'
        ? navigate('/admin/servicos/pacotes/novo')
        : setNewCategoriaOpen(true);
  const novoLabel = tab === 'procedimentos' ? t('servicos.newProcedure') : tab === 'pacotes' ? t('servicos.newPackage') : t('servicos.newCategory');

  const filtrosCategoria = [
    { key: '', label: t('comum.todos') },
    ...categorias.map((c) => ({ key: c.id, label: c.nome })),
  ];
  const categoriaAtual = filtrosCategoria.find((f) => f.key === categoriaFilter)?.label ?? t('comum.todos');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={t('navegacao.servicos')}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={novo} className="sm:hidden" aria-label={novoLabel}>
              <span className="sr-only">{novoLabel}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={novo} className="hidden sm:inline-flex">
              {novoLabel}
            </Button>
          </>
        }
      />

      <Tabs<Tab>
        className="mb-8"
        value={tab}
        onChange={(v) => {
          setTab(v);
          setSearch('');
        }}
        items={[
          { id: 'procedimentos', label: t('servicos.tabProcedures'), icon: <Brilho className="hidden h-4 w-4 sm:block" /> },
          { id: 'pacotes', label: t('profissional.novoag.packages'), icon: <VazioPacotes className="hidden h-4 w-4 sm:block" /> },
          { id: 'categorias', label: t('servicos.tabCategories'), icon: <VazioCategorias className="hidden h-4 w-4 sm:block" /> },
        ]}
      />

      {tab !== 'categorias' && (
        <div className="mb-8 flex flex-col gap-4">
          <CampoBusca
            placeholder={tab === 'pacotes' ? t('servicos.searchPkg') : t('servicos.searchProc')}
            aria-label={tab === 'pacotes' ? t('servicos.searchPkg') : t('servicos.searchProc')}
            value={search}
            onChange={setSearch}
          />
          {tab === 'procedimentos' && categorias.length > 0 && (
            <FiltroChips opcoes={filtrosCategoria} valor={categoriaFilter} onChange={setCategoriaFilter} />
          )}
        </div>
      )}

      {loading ? (
        <Loading />
      ) : tab === 'categorias' ? (
        <CategoriasList
          items={categorias}
          servicosCounts={countByCategoria(servicos)}
          onNew={() => setNewCategoriaOpen(true)}
          onEdit={setEditCategoria}
          onDelete={(c) => setDeleteTarget({ kind: 'cat', id: c.id, name: c.nome })}
        />
      ) : tab === 'procedimentos' ? (
        <ProcedimentosList
          items={procedimentosFiltrados}
          eyebrow={categoriaAtual}
          categorias={categorias}
          onNew={novo}
          onEdit={(s) => navigate(`/admin/servicos/editar/${s.id}`, { state: { procedure: s } })}
          onDelete={(s) => setDeleteTarget({ kind: 'svc', id: s.id, name: s.nome })}
          onToggleActive={async (s) => {
            try {
              await servicesRepo.update(s.id, { ativo: !s.ativo });
              await load();
            } catch (e) {
              toast.error(humanizeError(e, t('servicos.statusError')));
            }
          }}
        />
      ) : (
        <PacotesList
          items={pacotesFiltrados}
          onNew={novo}
          onEdit={(p) => navigate('/admin/servicos/pacotes/editar', { state: { pacote: p } })}
          onDelete={(p) => setDeleteTarget({ kind: 'pkg', id: p.id, name: p.titulo })}
          onToggleActive={async (p) => {
            try {
              await packagesRepo.updateTemplate(p.id, { ativo: !p.ativo });
              await load();
            } catch (e) {
              toast.error(humanizeError(e, t('servicos.statusError')));
            }
          }}
        />
      )}

      <CategoriaFormModal
        open={!!editCategoria || newCategoriaOpen}
        initial={editCategoria}
        onClose={() => {
          setEditCategoria(null);
          setNewCategoriaOpen(false);
        }}
        onSaved={async () => {
          setEditCategoria(null);
          setNewCategoriaOpen(false);
          await load();
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={deleteTarget?.kind === 'pkg' ? t('servicos.deactivatePkgTitle') : t('servicos.removeTitle')}
        message={
          deleteTarget?.kind === 'pkg'
            ? `${t('servicos.deactivatePkgMsgA')} "${deleteTarget?.name}"?`
            : `${t('servicos.removeMsgA')} "${deleteTarget?.name}"? ${t('profissional.config.cannotUndo')}`
        }
        variant="danger"
        loading={deleting}
        confirmLabel={deleteTarget?.kind === 'pkg' ? t('servicos.deactivate') : t('comum.remover')}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}

function countByCategoria(servicos: ServiceModel[]) {
  const map = new Map<string, number>();
  for (const s of servicos) {
    if (s.categoriaId) map.set(s.categoriaId, (map.get(s.categoriaId) ?? 0) + 1);
  }
  return map;
}

/** Sobretítulo + título com a contagem, como nas outras listas do admin. */
function Cabecalho({ eyebrow, titulo }: { eyebrow: string; titulo: string }) {
  return (
    <>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
    </>
  );
}

function BotaoRemover({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="icon-btn hover:!bg-status-error-light hover:text-status-error"
      aria-label={label}
      title={label}
    >
      <Excluir className="h-4 w-4" />
    </button>
  );
}

/** Preço com a oferta: valor da oferta em tinta e o cheio riscado em cinza. */
function Preco({ cheio, oferta }: { cheio: number; oferta?: number | null }) {
  const promo = oferta != null && oferta > 0 && oferta < cheio;
  if (!promo) return <>{moeda(cheio)}</>;
  return (
    <>
      {moeda(oferta)} <span className="text-xs font-normal text-ink-muted line-through">{moeda(cheio)}</span>
    </>
  );
}

function CategoriasList({
  items,
  servicosCounts,
  onNew,
  onEdit,
  onDelete,
}: {
  items: Categoria[];
  servicosCounts: Map<string, number>;
  onNew: () => void;
  onEdit: (c: Categoria) => void;
  onDelete: (c: Categoria) => void;
}) {
  const t = useT();
  if (items.length === 0)
    return (
      <EmptyState
        icon={<VazioCategorias />}
        title={t('servicos.noCategories')}
        description={t('servicos.noCategoriesDesc')}
        action={<Button leftIcon={<Adicionar />} onClick={onNew}>{t('servicos.newCategory')}</Button>}
      />
    );
  return (
    <section>
      <Cabecalho
        eyebrow={t('servicos.tabCategories')}
        titulo={items.length === 1 ? t('servicos.catCountOne') : t('servicos.catCountMany', { n: items.length })}
      />
      <ItemGrid>
        {items.map((c) => {
          const count = servicosCounts.get(c.id) ?? 0;
          return (
            <ItemCard
              key={c.id}
              onAbrir={() => onEdit(c)}
              midia={<ItemMiniatura icone={<CategoryIcon iconeUrl={c.iconeUrl} className="h-5 w-5" />} />}
              titulo={c.nome}
              menu={<BotaoRemover onClick={() => onDelete(c)} label={t('comum.remover')} />}
            >
              <p className="num">{count} {count === 1 ? t('servicos.procedure1') : t('servicos.procedureN')}</p>
            </ItemCard>
          );
        })}
      </ItemGrid>
    </section>
  );
}

function ProcedimentosList({
  items,
  eyebrow,
  categorias,
  onNew,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  items: ServiceModel[];
  eyebrow: string;
  categorias: Categoria[];
  onNew: () => void;
  onEdit: (s: ServiceModel) => void;
  onDelete: (s: ServiceModel) => void;
  onToggleActive: (s: ServiceModel) => void;
}) {
  const t = useT();
  if (items.length === 0)
    return (
      <EmptyState
        icon={<VazioProcedimentos />}
        title={t('servicos.noProcedures')}
        action={<Button leftIcon={<Adicionar />} onClick={onNew}>{t('servicos.newProcedure')}</Button>}
      />
    );
  const catName = (id?: string | null) => categorias.find((c) => c.id === id)?.nome ?? t('comum.semCategoria');
  return (
    <section>
      <Cabecalho
        eyebrow={eyebrow}
        titulo={items.length === 1 ? t('servicos.procCountOne') : t('servicos.procCountMany', { n: items.length })}
      />
      <ItemGrid>
        {items.map((s) => {
          const promo = s.precoPromocional != null && s.precoPromocional > 0 && s.precoPromocional < s.preco;
          return (
            <ItemCard
              key={s.id}
              onAbrir={() => onEdit(s)}
              apagado={!s.ativo}
              midia={<ItemMiniatura src={s.imagemUrl} icone={<Brilho />} />}
              titulo={s.nome}
              selos={
                <>
                  {promo && <Badge tone="warning">{t('servicos.offer')}</Badge>}
                  {!s.ativo && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
                </>
              }
              menu={<BotaoRemover onClick={() => onDelete(s)} label={t('comum.remover')} />}
              rodape={
                <>
                  <div className="flex min-w-0 gap-6">
                    <ItemDado rotulo={t('produtos.price')} valor={<Preco cheio={s.preco} oferta={s.precoPromocional} />} />
                    <ItemDado rotulo={t('servicos.duration')} valor={`${s.duracaoMinutos} min`} />
                  </div>
                  <div className="relative z-10">
                    <Toggle checked={s.ativo} onChange={() => onToggleActive(s)} label={t('servicos.activeToggle', { nome: s.nome })} />
                  </div>
                </>
              }
            >
              <p>{catName(s.categoriaId)}</p>
            </ItemCard>
          );
        })}
      </ItemGrid>
    </section>
  );
}

function PacotesList({
  items,
  onNew,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  items: PacoteTemplateModel[];
  onNew: () => void;
  onEdit: (p: PacoteTemplateModel) => void;
  onDelete: (p: PacoteTemplateModel) => void;
  onToggleActive: (p: PacoteTemplateModel) => void;
}) {
  const t = useT();
  if (items.length === 0)
    return (
      <EmptyState
        icon={<VazioPacotes />}
        title={t('servicos.noPackages')}
        action={<Button leftIcon={<Adicionar />} onClick={onNew}>{t('servicos.newPackage')}</Button>}
      />
    );
  return (
    <section>
      <Cabecalho
        eyebrow={t('profissional.novoag.packages')}
        titulo={items.length === 1 ? t('servicos.pkgCountOne') : t('servicos.pkgCountMany', { n: items.length })}
      />
      <ItemGrid>
        {items.map((p) => {
          const promo = p.precoPromocional != null && p.precoPromocional > 0 && p.precoPromocional < p.valorTotal;
          return (
            <ItemCard
              key={p.id}
              onAbrir={() => onEdit(p)}
              apagado={!p.ativo}
              midia={<ItemMiniatura src={p.imagemUrl} icone={<Layers />} />}
              titulo={p.titulo}
              selos={
                <>
                  {promo && <Badge tone="warning">{t('servicos.offer')}</Badge>}
                  {!p.ativo && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
                </>
              }
              menu={<BotaoRemover onClick={() => onDelete(p)} label={t('servicos.deactivate')} />}
              rodape={
                <>
                  <div className="flex min-w-0 gap-6">
                    <ItemDado rotulo={t('produtos.price')} valor={<Preco cheio={p.valorTotal} oferta={p.precoPromocional} />} />
                    <ItemDado rotulo={t('servicos.sessionsLabel')} valor={String(p.quantidadeSessoes)} />
                  </div>
                  <div className="relative z-10">
                    <Toggle checked={p.ativo} onChange={() => onToggleActive(p)} label={t('servicos.activeToggle', { nome: p.titulo })} />
                  </div>
                </>
              }
            >
              {p.descricao && <p className="line-clamp-2">{p.descricao}</p>}
            </ItemCard>
          );
        })}
      </ItemGrid>
    </section>
  );
}
