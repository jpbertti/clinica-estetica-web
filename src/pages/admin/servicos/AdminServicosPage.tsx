import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Camera,
  Folder,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import { supabase } from '@/lib/supabase';
import type { PacoteTemplateModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import {
  CATEGORY_ICONS,
  CATEGORY_ICON_KEYS,
  CategoryIcon,
  isHttpUrl,
} from '@/lib/categoryIcon';
import { Tabs } from '@/components/ui/Tabs';
import { otimizarImagem } from '@/features/fotos/utils/compressImage';

type Tab = 'categorias' | 'procedimentos' | 'pacotes';

interface Categoria {
  id: string;
  nome: string;
  iconeUrl?: string | null;
}

const EMPTY_CATEGORIAS: Categoria[] = [];
const EMPTY_SERVICOS: ServiceModel[] = [];
const EMPTY_PACOTES: PacoteTemplateModel[] = [];

export default function AdminServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [tab, setTab] = useState<Tab>('procedimentos');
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
        toast.success(t('srv.catRemoved'));
      } else if (deleteTarget.kind === 'svc') {
        await servicesRepo.remove(deleteTarget.id);
        toast.success(t('srv.procRemoved'));
      } else {
        // pacote: soft via update ativo=false (Flutter mostra exclusão definitiva via repo)
        await packagesRepo.updateTemplate(deleteTarget.id, { ativo: false });
        toast.success(t('srv.pkgDeactivated'));
      }
      await load();
    } catch (e: any) {
      // Fecha o diálogo SEMPRE para que o toast de erro fique visível —
      // sem isso a modal ficava sobreposta ao toast e parecia que o botão
      // "Remover" não fazia nada.
      toast.error(e?.message ?? t('srv.removeFail'));
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('nav.servicos')}
        subtitle={t('srv.subtitle')}
        actions={
          tab === 'procedimentos' ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/servicos/novo')}>
              {t('srv.newProcedure')}
            </Button>
          ) : tab === 'pacotes' ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/servicos/pacotes/novo')}>
              {t('srv.newPackage')}
            </Button>
          ) : (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setNewCategoriaOpen(true)}>
              {t('srv.newCategory')}
            </Button>
          )
        }
      />

      <Tabs<Tab>
        className="mb-4"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'procedimentos', label: t('srv.tabProcedures'), icon: <Sparkles className="h-4 w-4" /> },
          { id: 'pacotes', label: t('prof.novoag.packages'), icon: <Layers className="h-4 w-4" /> },
          { id: 'categorias', label: t('srv.tabCategories'), icon: <Folder className="h-4 w-4" /> },
        ]}
      />

      {tab !== 'categorias' && (
        <Card className="mb-3">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <Input
              leftIcon={<Search className="h-4 w-4" />}
              placeholder={tab === 'pacotes' ? t('srv.searchPkg') : t('srv.searchProc')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="md:flex-1"
            />
            {tab === 'procedimentos' && (
              <select
                value={categoriaFilter}
                onChange={(e) => setCategoriaFilter(e.target.value)}
                className="input-field md:w-56"
              >
                <option value="">{t('srv.allCategories')}</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            )}
          </div>
        </Card>
      )}

      {loading ? (
        <Loading />
      ) : tab === 'categorias' ? (
        <CategoriasList
          items={categorias}
          servicosCounts={countByCategoria(servicos)}
          onEdit={setEditCategoria}
          onDelete={(c) => setDeleteTarget({ kind: 'cat', id: c.id, name: c.nome })}
        />
      ) : tab === 'procedimentos' ? (
        <ProcedimentosList
          items={procedimentosFiltrados}
          categorias={categorias}
          onEdit={(s) => navigate(`/admin/servicos/editar/${s.id}`, { state: { procedure: s } })}
          onDelete={(s) => setDeleteTarget({ kind: 'svc', id: s.id, name: s.nome })}
          onToggleActive={async (s) => {
            try {
              await servicesRepo.update(s.id, { ativo: !s.ativo });
              await load();
            } catch (e: any) {
              toast.error(e?.message ?? t('srv.statusError'));
            }
          }}
        />
      ) : (
        <PacotesList
          items={pacotesFiltrados}
          onEdit={(p) => navigate('/admin/servicos/pacotes/editar', { state: { pacote: p } })}
          onDelete={(p) => setDeleteTarget({ kind: 'pkg', id: p.id, name: p.titulo })}
          onToggleActive={async (p) => {
            try {
              await packagesRepo.updateTemplate(p.id, { ativo: !p.ativo });
              await load();
            } catch (e: any) {
              toast.error(e?.message ?? t('srv.statusError'));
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
        title={deleteTarget?.kind === 'pkg' ? t('srv.deactivatePkgTitle') : t('srv.removeTitle')}
        message={
          deleteTarget?.kind === 'pkg'
            ? `${t('srv.deactivatePkgMsgA')} "${deleteTarget?.name}"?`
            : `${t('srv.removeMsgA')} "${deleteTarget?.name}"? ${t('prof.config.cannotUndo')}`
        }
        variant="danger"
        loading={deleting}
        confirmLabel={deleteTarget?.kind === 'pkg' ? t('srv.deactivate') : t('common.remover')}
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

function CategoriasList({
  items,
  servicosCounts,
  onEdit,
  onDelete,
}: {
  items: Categoria[];
  servicosCounts: Map<string, number>;
  onEdit: (c: Categoria) => void;
  onDelete: (c: Categoria) => void;
}) {
  const t = useT();
  if (items.length === 0) return <EmptyState icon={<Folder className="h-10 w-10" />} title={t('srv.noCategories')} />;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((c) => {
        const count = servicosCounts.get(c.id) ?? 0;
        return (
          <Card key={c.id} className="flex items-center gap-3">
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-soft-green text-primary">
              <CategoryIcon iconeUrl={c.iconeUrl} className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate font-display text-base font-bold text-primary">{c.nome}</p>
              <p className="text-xs text-ink-muted">
                {count} {count === 1 ? t('srv.procedure1') : t('srv.procedureN')}
              </p>
            </div>
            <button type="button" onClick={() => onEdit(c)} className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary">
              <Pencil className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onDelete(c)} className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-status-error">
              <Trash2 className="h-4 w-4" />
            </button>
          </Card>
        );
      })}
    </div>
  );
}

function ProcedimentosList({
  items,
  categorias,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  items: ServiceModel[];
  categorias: Categoria[];
  onEdit: (s: ServiceModel) => void;
  onDelete: (s: ServiceModel) => void;
  onToggleActive: (s: ServiceModel) => void;
}) {
  const t = useT();
  if (items.length === 0)
    return <EmptyState icon={<Sparkles className="h-10 w-10" />} title={t('srv.noProcedures')} />;
  const catName = (id?: string | null) => categorias.find((c) => c.id === id)?.nome ?? t('common.semCategoria');
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((s) => {
        const promo =
          s.precoPromocional != null && s.precoPromocional > 0 && s.precoPromocional < s.preco;
        return (
          <Card key={s.id} className={cn(!s.ativo && 'opacity-60')}>
            <div className="flex items-start gap-3">
              <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                {s.imagemUrl ? (
                  <img loading="lazy" decoding="async" src={s.imagemUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-primary">
                    <Sparkles className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate font-display text-base font-bold text-primary">{s.nome}</p>
                <p className="truncate text-xs text-ink-muted">{catName(s.categoriaId)}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {promo ? (
                    <>
                      <span className="text-sm font-bold text-accent">{currency(s.precoPromocional!)}</span>
                      <span className="text-xs text-ink-muted line-through">{currency(s.preco)}</span>
                      <Badge tone="warning">{t('srv.offer')}</Badge>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-primary">{currency(s.preco)}</span>
                  )}
                  <span className="text-xs text-ink-muted">· {s.duracaoMinutos} min</span>
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={s.ativo}
                  onChange={() => onToggleActive(s)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="font-semibold text-primary">{s.ativo ? t('common.ativo') : t('common.inativo')}</span>
              </label>
              <div className="flex gap-1">
                <button type="button" onClick={() => onEdit(s)} className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => onDelete(s)} className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-status-error">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function PacotesList({
  items,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  items: PacoteTemplateModel[];
  onEdit: (p: PacoteTemplateModel) => void;
  onDelete: (p: PacoteTemplateModel) => void;
  onToggleActive: (p: PacoteTemplateModel) => void;
}) {
  const t = useT();
  if (items.length === 0) return <EmptyState icon={<Layers className="h-10 w-10" />} title={t('srv.noPackages')} />;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((p) => {
        const promo = p.precoPromocional != null && p.precoPromocional > 0 && p.precoPromocional < p.valorTotal;
        return (
          <Card key={p.id} className={cn(!p.ativo && 'opacity-60')}>
            <div className="flex items-start gap-3">
              <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-soft-gold">
                {p.imagemUrl ? (
                  <img loading="lazy" decoding="async" src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-accent">
                    <Layers className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate font-display text-base font-bold text-primary">{p.titulo}</p>
                <p className="line-clamp-2 text-xs text-ink-muted">{p.descricao ?? t('common.semDescricao')}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {promo ? (
                    <>
                      <span className="text-sm font-bold text-accent">{currency(p.precoPromocional!)}</span>
                      <span className="text-xs text-ink-muted line-through">{currency(p.valorTotal)}</span>
                      <Badge tone="warning">{t('srv.offer')}</Badge>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-primary">{currency(p.valorTotal)}</span>
                  )}
                  <span className="text-xs text-ink-muted">· {p.quantidadeSessoes} {t('srv.sessions')}</span>
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={p.ativo}
                  onChange={() => onToggleActive(p)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="font-semibold text-primary">{p.ativo ? t('common.ativo') : t('common.inativo')}</span>
              </label>
              <div className="flex gap-1">
                <button type="button" onClick={() => onEdit(p)} className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => onDelete(p)} className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-status-error">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function CategoriaFormModal({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: Categoria | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [nome, setNome] = useState('');
  /** Valor canônico que será salvo em `icone_url`: nome de ícone OU URL http. */
  const [iconeUrl, setIconeUrl] = useState<string>('');
  /** Preview local (Data URL) quando o usuário acabou de selecionar arquivo. */
  const [previewLocal, setPreviewLocal] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setNome(initial?.nome ?? '');
    setIconeUrl(initial?.iconeUrl ?? 'spa');
    setPreviewLocal(null);
    setUploadFile(null);
    setSaving(false);
  }, [open, initial?.id]);

  const usingImage = isHttpUrl(iconeUrl) || !!previewLocal;

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('srv.selectImage'));
      return;
    }
    setUploadFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setPreviewLocal(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const uploadImage = async (original: File): Promise<string | null> => {
    try {
      const file = await otimizarImagem(original, 1200);
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `categorias/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('perfis')
        .upload(path, file, { cacheControl: '3600', upsert: false });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('perfis').getPublicUrl(path);
      return data.publicUrl;
    } catch (e) {
      console.warn('Falha upload categoria:', e);
      return null;
    }
  };

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('srv.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      let finalIcone: string | null = iconeUrl.trim() || null;
      if (uploadFile) {
        const uploaded = await uploadImage(uploadFile);
        if (uploaded) {
          finalIcone = uploaded;
        } else if (!initial) {
          toast.error(t('srv.uploadFail'));
          setSaving(false);
          return;
        }
        // Se editando e o upload falhou, mantém o valor anterior.
      }
      if (initial) {
        await servicesRepo.updateCategory(initial.id, {
          nome: nome.trim(),
          iconeUrl: finalIcone,
        });
        toast.success(t('srv.catUpdated'));
      } else {
        if (!clinicaAtivaId) {
          toast.error(t('srv.noActiveClinic'));
          return;
        }
        await servicesRepo.createCategory(clinicaAtivaId, {
          nome: nome.trim(),
          iconeUrl: finalIcone,
        });
        toast.success(t('srv.catCreated'));
      }
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? t('srv.editCategory') : t('srv.newCategoryTitle')}
      icon={<Folder className="h-5 w-5" />}
      size="sm"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel"
            onClick={onClose}
            disabled={saving}
          >
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {t('common.salvar')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Preview */}
        <div className="flex justify-center">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-4 border-soft-green bg-bg-card text-primary shadow-card">
            {previewLocal ? (
              <img loading="lazy" decoding="async" src={previewLocal} alt="" className="h-full w-full object-cover" />
            ) : (
              <CategoryIcon iconeUrl={iconeUrl} className="h-9 w-9" fallback={<ImagePlus className="h-9 w-9 text-divider" />} />
            )}
          </div>
        </div>

        <Input label={t('srv.categoryName')} value={nome} onChange={(e) => setNome(e.target.value)} />

        {/* Grade de ícones predefinidos + opção de upload */}
        <div>
          <p className="mb-2 text-xs font-semibold text-ink-muted">
            {t('srv.icon')}
          </p>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
            {/* Botão upload */}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={cn(
                'flex aspect-square items-center justify-center rounded-lg border-2 transition',
                usingImage
                  ? 'border-accent bg-primary text-white shadow-card'
                  : 'border-divider bg-bg-card text-primary hover:bg-bg'
              )}
              title={t('srv.sendImage')}
            >
              <Camera className="h-5 w-5" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePickFile(e.target.files?.[0] ?? null)}
            />

            {/* Ícones */}
            {CATEGORY_ICON_KEYS.map((key) => {
              const Cmp = CATEGORY_ICONS[key];
              const selected = !usingImage && iconeUrl === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setIconeUrl(key);
                    setPreviewLocal(null);
                    setUploadFile(null);
                  }}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-lg border-2 transition',
                    selected
                      ? 'border-accent bg-primary text-white shadow-card'
                      : 'border-divider bg-bg-card text-primary/60 hover:bg-bg hover:text-primary'
                  )}
                  title={key}
                >
                  <Cmp className="h-5 w-5" />
                </button>
              );
            })}
          </div>
          {usingImage && (
            <button
              type="button"
              onClick={() => {
                setIconeUrl('spa');
                setPreviewLocal(null);
                setUploadFile(null);
              }}
              className="mt-2 text-xs font-semibold text-status-error hover:underline"
            >
              {t('srv.removeImageUseDefault')}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
