import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  ChevronRight,
  Image as ImageIcon,
  Layers,
  Link2,
  Plus,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { promotionsRepo } from '@/repositories/promotions';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, PromotionModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

interface EditState {
  id?: string;
  titulo: string;
  subtitulo: string;
  imagemUrl: string;
  imageFile?: File | null;
  servicoId?: string | null;
  pacoteId?: string | null;
  servicoNome?: string | null;
  pacoteNome?: string | null;
  ordem: number;
  ativo: boolean;
  _dirty?: boolean;
  _new?: boolean;
}

export default function AdminGerenciadorPromocoesPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [promos, setPromos] = useState<EditState[]>([]);
  const [pendingDeletions, setPendingDeletions] = useState<Set<string>>(new Set());
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [pacotes, setPacotes] = useState<PacoteTemplateModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [linkingIndex, setLinkingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const load = async () => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [list, svcs, pkgs] = await Promise.all([
        promotionsRepo.listAll(clinicaAtivaId),
        servicesRepo.listActive(clinicaAtivaId),
        packagesRepo.listTemplates(clinicaAtivaId, true),
      ]);
      setPromos(
        list.map(promotionToEdit)
      );
      setServices(svcs);
      setPacotes(pkgs);
      setPendingDeletions(new Set());
    } catch (e: any) {
      toast.error(e?.message ?? t('promo.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updatePromo = (idx: number, patch: Partial<EditState>) => {
    setPromos((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch, _dirty: true } : p))
    );
  };

  const addPromo = () => {
    setPromos((prev) => [
      ...prev,
      {
        titulo: t('promo.newDefault'),
        subtitulo: '',
        imagemUrl: '',
        ordem: prev.length + 1,
        ativo: true,
        _new: true,
        _dirty: true,
      },
    ]);
  };

  const removePromo = (idx: number) => {
    const target = promos[idx];
    if (target.id && !target._new) {
      setPendingDeletions((prev) => new Set(prev).add(target.id!));
    }
    setPromos((prev) => prev.filter((_, i) => i !== idx));
  };

  const move = (idx: number, dir: -1 | 1) => {
    setPromos((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      // recalcula ordem
      return next.map((p, i) => ({ ...p, ordem: i + 1, _dirty: true }));
    });
  };

  const pickImage = async (idx: number, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procf.invalidImage'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      updatePromo(idx, { imagemUrl: (e.target?.result as string) ?? '', imageFile: file });
    };
    reader.readAsDataURL(file);
  };

  const onLink = (kind: 'servico' | 'pacote' | 'clear', id?: string, nome?: string) => {
    if (linkingIndex === null) return;
    const patch: Partial<EditState> = {};
    if (kind === 'clear') {
      patch.servicoId = null;
      patch.pacoteId = null;
      patch.servicoNome = null;
      patch.pacoteNome = null;
    } else if (kind === 'servico') {
      patch.servicoId = id;
      patch.servicoNome = nome;
      patch.pacoteId = null;
      patch.pacoteNome = null;
    } else {
      patch.pacoteId = id;
      patch.pacoteNome = nome;
      patch.servicoId = null;
      patch.servicoNome = null;
    }
    updatePromo(linkingIndex, patch);
    setLinkingIndex(null);
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      // 1) Deletar pendentes
      for (const id of pendingDeletions) {
        await promotionsRepo.remove(id);
      }
      // 2) Salvar/atualizar todos
      for (const p of promos) {
        if (!p._dirty && !p._new) continue;
        let imageUrl = p.imagemUrl;
        if (p.imageFile) {
          imageUrl = await promotionsRepo.uploadImage(p.imageFile);
        }
        if (!clinicaAtivaId) continue;
        await promotionsRepo.upsert(clinicaAtivaId, {
          id: p.id,
          titulo: p.titulo.trim(),
          subtitulo: p.subtitulo.trim(),
          imagemUrl: imageUrl,
          servicoId: p.servicoId ?? null,
          pacoteId: p.pacoteId ?? null,
          ordem: p.ordem,
          ativo: p.ativo,
        });
      }
      toast.success(t('promo.saved'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={t('promo.title')}
        subtitle={t('promo.subtitle')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={addPromo}>
            {t('promo.newBanner')}
          </Button>
        }
      />

      {promos.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-10 w-10" />}
          title={t('promo.none')}
          description={t('promo.noneDesc')}
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={addPromo}>
              {t('common.adicionar')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {promos.map((p, idx) => (
            <PromoEditor
              key={p.id ?? `new-${idx}`}
              promo={p}
              index={idx}
              total={promos.length}
              onChange={(patch) => updatePromo(idx, patch)}
              onMove={(dir) => move(idx, dir)}
              onImagePick={(file) => pickImage(idx, file)}
              onLink={() => setLinkingIndex(idx)}
              onRemove={() => setDeleteIndex(idx)}
            />
          ))}
        </div>
      )}

      {/* Ações abaixo dos banners */}
      <div className="mt-6 flex justify-end gap-2">
        <Button
          variant="text"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate('/admin/configuracoes')}
        >
          {t('common.voltar')}
        </Button>
        <Button onClick={handleSaveAll} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {t('common.saveChanges')}
        </Button>
      </div>

      <LinkModal
        open={linkingIndex !== null}
        services={services}
        pacotes={pacotes}
        onClose={() => setLinkingIndex(null)}
        onPick={onLink}
        current={
          linkingIndex !== null
            ? {
                servicoId: promos[linkingIndex]?.servicoId ?? null,
                pacoteId: promos[linkingIndex]?.pacoteId ?? null,
              }
            : null
        }
      />

      <ConfirmDialog
        open={deleteIndex !== null}
        title={t('promo.removeTitle')}
        message={t('promo.removeMsg')}
        variant="danger"
        confirmLabel={t('common.remover')}
        onConfirm={() => {
          if (deleteIndex !== null) removePromo(deleteIndex);
          setDeleteIndex(null);
        }}
        onCancel={() => setDeleteIndex(null)}
      />
    </div>
  );
}

function promotionToEdit(p: PromotionModel): EditState {
  return {
    id: p.id,
    titulo: p.titulo,
    subtitulo: p.subtitulo ?? '',
    imagemUrl: p.imagemUrl ?? '',
    servicoId: p.servicoId ?? null,
    pacoteId: p.pacoteId ?? null,
    servicoNome: p.servico?.nome ?? null,
    pacoteNome: p.pacote?.titulo ?? null,
    ordem: p.ordem,
    ativo: p.ativo,
  };
}

function PromoEditor({
  promo,
  index,
  total,
  onChange,
  onMove,
  onImagePick,
  onLink,
  onRemove,
}: {
  promo: EditState;
  index: number;
  total: number;
  onChange: (patch: Partial<EditState>) => void;
  onMove: (dir: -1 | 1) => void;
  onImagePick: (file: File | null) => void;
  onLink: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-widest text-accent">
          {t('promo.banner')} #{index + 1}
        </p>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary disabled:opacity-30"
            title={t('promo.moveUp')}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary disabled:opacity-30"
            title={t('promo.moveDown')}
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <label className="ml-2 inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={promo.ativo}
              onChange={(e) => onChange({ ativo: e.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            <span className="font-semibold text-primary">{promo.ativo ? t('common.ativo') : t('common.inativo')}</span>
          </label>
          <button
            onClick={onRemove}
            className="ml-2 rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-status-error"
            title={t('common.remover')}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-1">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-divider bg-soft-green">
            {promo.imagemUrl ? (
              <img src={promo.imagemUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-primary">
                <ImageIcon className="h-10 w-10" />
              </div>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white shadow-card hover:opacity-90"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onImagePick(e.target.files?.[0] ?? null)}
            />
          </div>
          <Input
            value={promo.imagemUrl}
            onChange={(e) => onChange({ imagemUrl: e.target.value })}
            placeholder={t('promo.imageUrlPlaceholder')}
            className="mt-2 !py-2 text-xs"
          />
        </div>

        <div className="space-y-3 md:col-span-2">
          <Input
            label={t('promo.titleLabel')}
            value={promo.titulo}
            onChange={(e) => onChange({ titulo: e.target.value })}
          />
          <Input
            label={t('promo.subtitleLabel')}
            value={promo.subtitulo}
            onChange={(e) => onChange({ subtitulo: e.target.value })}
            placeholder={t('promo.subtitlePlaceholder')}
          />
          <div>
            <label className="label">{t('promo.link')}</label>
            <button
              type="button"
              onClick={onLink}
              className="flex w-full items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3 text-left hover:bg-bg"
            >
              <span className="rounded-md bg-primary/10 p-2 text-primary">
                {promo.pacoteId ? <Layers className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
              </span>
              <div className="flex-1 min-w-0">
                {promo.servicoNome ? (
                  <>
                    <p className="text-[10px] uppercase tracking-widest text-ink-muted">{t('common.servico')}</p>
                    <p className="font-semibold text-primary">{promo.servicoNome}</p>
                  </>
                ) : promo.pacoteNome ? (
                  <>
                    <p className="text-[10px] uppercase tracking-widest text-ink-muted">{t('clidet.pkgFallback')}</p>
                    <p className="font-semibold text-primary">{promo.pacoteNome}</p>
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">{t('promo.clickToLink')}</p>
                )}
              </div>
              <Link2 className="h-4 w-4 text-accent" />
              <ChevronRight className="h-4 w-4 text-accent" />
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function LinkModal({
  open,
  services,
  pacotes,
  onClose,
  onPick,
  current,
}: {
  open: boolean;
  services: ServiceModel[];
  pacotes: PacoteTemplateModel[];
  onClose: () => void;
  onPick: (kind: 'servico' | 'pacote' | 'clear', id?: string, nome?: string) => void;
  current: { servicoId: string | null; pacoteId: string | null } | null;
}) {
  const t = useT();
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (open) setSearch('');
  }, [open]);
  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.nome.toLowerCase().includes(q));
  }, [services, search]);
  const filteredPacotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pacotes;
    return pacotes.filter((p) => p.titulo.toLowerCase().includes(q));
  }, [pacotes, search]);

  return (
    <Modal open={open} onClose={onClose} title={t('promo.linkTitle')} icon={<Link2 className="h-5 w-5" />} size="lg" disableBackdropClose>
      <Input
        leftIcon={<Search className="h-4 w-4" />}
        placeholder={t('prof.novoag.searchProc')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {current && (current.servicoId || current.pacoteId) && (
        <button
          onClick={() => onPick('clear')}
          className="mt-3 inline-flex items-center gap-2 rounded-md bg-status-error-light px-3 py-2 text-xs font-bold text-status-error hover:opacity-90"
        >
          <X className="h-3 w-3" /> {t('promo.removeCurrentLink')}
        </button>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-accent">
            <Sparkles className="mr-1 inline h-3 w-3" /> {t('nav.servicos')}
          </p>
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto rounded-lg border border-divider bg-white">
            {filteredServices.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => onPick('servico', s.id, s.nome)}
                  className={cn(
                    'flex w-full items-center px-3 py-2 text-left text-sm hover:bg-bg',
                    current?.servicoId === s.id && 'bg-primary/5 font-bold text-primary'
                  )}
                >
                  {s.nome}
                </button>
              </li>
            ))}
            {filteredServices.length === 0 && (
              <li className="px-3 py-2 text-xs text-ink-muted">{t('promo.noServiceFound')}</li>
            )}
          </ul>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-accent">
            <Layers className="mr-1 inline h-3 w-3" /> {t('prof.novoag.packages')}
          </p>
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto rounded-lg border border-divider bg-white">
            {filteredPacotes.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => onPick('pacote', p.id, p.titulo)}
                  className={cn(
                    'flex w-full items-center px-3 py-2 text-left text-sm hover:bg-bg',
                    current?.pacoteId === p.id && 'bg-primary/5 font-bold text-primary'
                  )}
                >
                  {p.titulo}
                </button>
              </li>
            ))}
            {filteredPacotes.length === 0 && (
              <li className="px-3 py-2 text-xs text-ink-muted">{t('promo.noPackageFound')}</li>
            )}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
