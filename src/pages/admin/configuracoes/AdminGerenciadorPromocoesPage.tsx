import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  Image as ImageIcon,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { promotionsRepo } from '@/repositories/promotions';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, PromotionModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { atualizarTelas } from '@/lib/queryClient';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Brilho = iconeSistema('brilho');
const Pacotes = iconeSistema('vazio-pacotes');
const Adicionar = iconeSistema('adicionar');
const Promocao = iconeSistema('promocao');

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
  const falhou = useFalhaAoCarregar();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [promos, setPromos] = useState<EditState[]>([]);
  const [pendingDeletions, setPendingDeletions] = useState<Set<string>>(new Set());
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [pacotes, setPacotes] = useState<PacoteTemplateModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [linkingIndex, setLinkingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const load = useEvento(async () => {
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
      setPromos(list.map(promotionToEdit));
      setServices(svcs);
      setPacotes(pkgs);
      setPendingDeletions(new Set());
    } catch (e) {
      falhou(e);
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    load();
  }, [load]);

  const updatePromo = (idx: number, patch: Partial<EditState>) => {
    setPromos((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch, _dirty: true } : p)));
  };

  const addPromo = () => {
    setPromos((prev) => [
      ...prev,
      {
        titulo: t('promocoes.newDefault'),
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
    setPromos((prev) => prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, ordem: i + 1, _dirty: p._dirty || p.ordem !== i + 1 })));
  };

  const move = (idx: number, dir: -1 | 1) => {
    setPromos((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next.map((p, i) => ({ ...p, ordem: i + 1, _dirty: true }));
    });
  };

  const pickImage = async (idx: number, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procedimentoForm.invalidImage'));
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
    const patch: Partial<EditState> =
      kind === 'clear'
        ? { servicoId: null, servicoNome: null, pacoteId: null, pacoteNome: null }
        : kind === 'servico'
          ? { servicoId: id, servicoNome: nome, pacoteId: null, pacoteNome: null }
          : { pacoteId: id, pacoteNome: nome, servicoId: null, servicoNome: null };
    updatePromo(linkingIndex, patch);
    setLinkingIndex(null);
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      for (const id of pendingDeletions) {
        await promotionsRepo.remove(id);
      }
      for (const p of promos) {
        if (!p._dirty && !p._new) continue;
        let imageUrl = p.imagemUrl;
        if (p.imageFile) {
          imageUrl = await promotionsRepo.uploadImage(clinicaAtivaId!, p.imageFile);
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
      void atualizarTelas();
      toast.success(t('promocoes.saved'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  const novoLabel = t('promocoes.newBanner');
  const temAlteracao = pendingDeletions.size > 0 || promos.some((p) => p._dirty || p._new);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back="/admin/configuracoes"
        title={t('promocoes.title')}
        subtitle={t('promocoes.subtitle')}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={addPromo} className="sm:hidden" aria-label={novoLabel}>
              <span className="sr-only">{novoLabel}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={addPromo} className="hidden sm:inline-flex">
              {novoLabel}
            </Button>
          </>
        }
      />

      {promos.length === 0 ? (
        <EmptyState
          icon={<Promocao />}
          title={t('promocoes.none')}
          description={t('promocoes.noneDesc')}
          action={
            <Button leftIcon={<Adicionar />} onClick={addPromo}>
              {novoLabel}
            </Button>
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{t('promocoes.eyebrowList')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {promos.length === 1 ? t('promocoes.countOne') : t('promocoes.countMany', { n: promos.length })}
          </h2>
          <div className="flex flex-col gap-6">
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
        </section>
      )}

      {(promos.length > 0 || pendingDeletions.size > 0) && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSaveAll} loading={saving} disabled={!temAlteracao}>
            {t('comum.saveChanges')}
          </Button>
        </StickyActionBar>
      )}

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
        title={t('promocoes.removeTitle')}
        message={t('promocoes.removeMsg')}
        variant="danger"
        confirmLabel={t('comum.remover')}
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
  const vinculoNome = promo.servicoNome ?? promo.pacoteNome;
  const imagemLabel = promo.imagemUrl ? t('promocoes.changeImage') : t('promocoes.addImage');

  return (
    <article className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {/* Imagem do banner, do jeito que o cliente vê */}
      <div className="relative aspect-[16/9] w-full bg-soft-green md:aspect-[21/9]">
        {promo.imagemUrl ? (
          <img
            loading="lazy"
            decoding="async"
            src={promo.imagemUrl}
            alt=""
            className={cn('h-full w-full object-cover transition-opacity duration-fast', !promo.ativo && 'opacity-50')}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-primary/40">
            <ImageIcon className="h-12 w-12" />
          </div>
        )}
        {!promo.ativo && (
          <span className="absolute left-3 top-3 rounded-full bg-bg-card px-3 py-1 text-xs font-semibold text-ink-muted shadow-card">
            {t('promocoes.hidden')}
          </span>
        )}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white shadow-card hover:opacity-90"
          aria-label={imagemLabel}
          title={imagemLabel}
        >
          <Camera className="h-5 w-5" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onImagePick(e.target.files?.[0] ?? null)}
        />
      </div>

      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-1">
          <p className="eyebrow flex-1">{t('promocoes.bannerN', { n: index + 1 })}</p>
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="icon-btn disabled:opacity-30"
            aria-label={t('promocoes.moveUp')}
            title={t('promocoes.moveUp')}
          >
            <ArrowUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="icon-btn disabled:opacity-30"
            aria-label={t('promocoes.moveDown')}
            title={t('promocoes.moveDown')}
          >
            <ArrowDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="icon-btn text-status-error hover:text-status-error"
            aria-label={t('comum.remover')}
            title={t('comum.remover')}
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>

        <Input label={t('promocoes.titleLabel')} value={promo.titulo} onChange={(e) => onChange({ titulo: e.target.value })} />
        <Input
          label={t('promocoes.subtitleLabel')}
          value={promo.subtitulo}
          onChange={(e) => onChange({ subtitulo: e.target.value })}
          placeholder={t('promocoes.subtitlePlaceholder')}
        />

        <div>
          <p className="label">{t('promocoes.link')}</p>
          <button
            type="button"
            onClick={onLink}
            className="flex w-full items-center gap-3 rounded-xl border border-divider bg-bg-card px-4 py-3 text-left transition-colors duration-fast hover:bg-bg"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-green text-primary">
              {promo.pacoteId ? <Pacotes /> : <Brilho />}
            </span>
            <span className="min-w-0 flex-1">
              {vinculoNome ? (
                <>
                  <span className="block text-xs text-ink-muted">
                    {promo.servicoNome ? t('comum.servico') : t('clienteDetalhe.pkgFallback')}
                  </span>
                  <span className="block truncate font-semibold text-ink">{vinculoNome}</span>
                </>
              ) : (
                <span className="block text-sm text-ink-muted">{t('promocoes.clickToLink')}</span>
              )}
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-accent" />
          </button>
        </div>

        <div className="flex items-center gap-3 border-t border-divider pt-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-primary">{t('promocoes.showOnHome')}</p>
            <p className="text-sm text-ink-muted">{t('promocoes.showOnHomeHint')}</p>
          </div>
          <Toggle checked={promo.ativo} onChange={(v) => onChange({ ativo: v })} label={t('promocoes.showOnHome')} />
        </div>
      </div>
    </article>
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
    <Modal open={open} onClose={onClose} title={t('promocoes.linkTitle')} icon={<Link2 className="h-5 w-5" />} size="lg" disableBackdropClose>
      <CampoBusca
        placeholder={t('profissional.novoag.searchProc')}
        value={search}
        onChange={setSearch}
      />
      {current && (current.servicoId || current.pacoteId) && (
        <button
          type="button"
          onClick={() => onPick('clear')}
          className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-status-error hover:underline"
        >
          <X className="h-4 w-4" /> {t('promocoes.removeCurrentLink')}
        </button>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ListaVinculo
          titulo={t('navegacao.servicos')}
          icone={<Brilho />}
          vazio={t('promocoes.noServiceFound')}
          itens={filteredServices.map((s) => ({ id: s.id, nome: s.nome }))}
          selecionado={current?.servicoId ?? null}
          onPick={(id, nome) => onPick('servico', id, nome)}
        />
        <ListaVinculo
          titulo={t('profissional.novoag.packages')}
          icone={<Pacotes />}
          vazio={t('promocoes.noPackageFound')}
          itens={filteredPacotes.map((p) => ({ id: p.id, nome: p.titulo }))}
          selecionado={current?.pacoteId ?? null}
          onPick={(id, nome) => onPick('pacote', id, nome)}
        />
      </div>
    </Modal>
  );
}

function ListaVinculo({
  titulo,
  icone,
  vazio,
  itens,
  selecionado,
  onPick,
}: {
  titulo: string;
  icone: ReactNode;
  vazio: string;
  itens: { id: string; nome: string }[];
  selecionado: string | null;
  onPick: (id: string, nome: string) => void;
}) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
        {icone} {titulo}
      </p>
      <ul className="max-h-72 divide-y divide-divider overflow-y-auto rounded-xl border border-divider bg-bg-card">
        {itens.map((i) => {
          const ativo = selecionado === i.id;
          return (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => onPick(i.id, i.nome)}
                className={cn(
                  'flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-ink transition-colors duration-fast hover:bg-bg',
                  ativo && 'bg-soft-green font-semibold text-primary',
                )}
              >
                <span className="min-w-0 flex-1 truncate">{i.nome}</span>
                {ativo && <Check className="h-4 w-4 shrink-0 text-accent" />}
              </button>
            </li>
          );
        })}
        {itens.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">{vazio}</li>}
      </ul>
    </div>
  );
}
