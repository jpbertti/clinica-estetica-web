/**
 * Janela de criar ou editar categoria de serviço. Abre na aba Categorias da
 * lista de serviços e no cadastro do serviço e do pacote ("Nova categoria"),
 * que já escolhe a categoria criada.
 */
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Camera, ImagePlus } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { CategoryIcon, isHttpUrl } from '@/lib/categoryIcon';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { GradeBiblioteca } from '@/features/biblioteca/GradeBiblioteca';
import { ICONES_CATEGORIA, caminhoIconeCategoria } from '@/features/biblioteca/biblioteca';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioCategorias = iconeSistema('vazio-categorias');

export interface Categoria {
  id: string;
  nome: string;
  iconeUrl?: string | null;
}

export function CategoriaFormModal({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: Categoria | null;
  onClose: () => void;
  /** Recebe a categoria gravada (a nova já com o id), para quem abriu escolher. */
  onSaved: (categoria: { id: string; nome: string }) => void;
}) {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [nome, setNome] = useState('');
  /** Valor salvo em `icone_url`: caminho da biblioteca (`/icons/...`), URL enviada ou ícone antigo. */
  const [iconeUrl, setIconeUrl] = useState<string>('');
  /** Preview local (Data URL) quando o usuário acabou de selecionar arquivo. */
  const [previewLocal, setPreviewLocal] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const abrirFormulario = useEvento(() => {
    if (!open) return;
    setNome(initial?.nome ?? '');
    setIconeUrl(initial?.iconeUrl ?? '');
    setPreviewLocal(null);
    setUploadFile(null);
    setSaving(false);
  });
  useEffect(() => abrirFormulario(), [open, initial?.id, abrirFormulario]);

  const usingImage = isHttpUrl(iconeUrl) || !!previewLocal;

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('servicos.selectImage'));
      return;
    }
    setUploadFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setPreviewLocal(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const uploadImage = async (original: File): Promise<string | null> => {
    try {
      if (!clinicaAtivaId) return null;
      return await enviarImagemPublica('servicos', clinicaAtivaId, original, { prefixo: 'categoria' });
    } catch (e) {
      console.warn('Falha upload categoria:', e);
      return null;
    }
  };

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('servicos.nameRequired'));
      return;
    }
    setSaving(true);
    let salva: { id: string; nome: string };
    try {
      let finalIcone: string | null = iconeUrl.trim() || null;
      if (uploadFile) {
        const uploaded = await uploadImage(uploadFile);
        if (uploaded) {
          finalIcone = uploaded;
        } else if (!initial) {
          toast.error(t('servicos.uploadFail'));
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
        toast.success(t('servicos.catUpdated'));
        salva = { id: initial.id, nome: nome.trim() };
      } else {
        if (!clinicaAtivaId) {
          toast.error(t('servicos.noActiveClinic'));
          return;
        }
        const nova = await servicesRepo.createCategory(clinicaAtivaId, {
          nome: nome.trim(),
          iconeUrl: finalIcone,
        });
        toast.success(t('servicos.catCreated'));
        salva = { id: nova.id, nome: nova.nome };
      }
      void atualizarTelas();
      onSaved(salva);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? t('servicos.editCategory') : t('servicos.newCategoryTitle')}
      icon={<VazioCategorias />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel"
            onClick={onClose}
            disabled={saving}
          >
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {t('comum.salvar')}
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

        <Input label={t('servicos.categoryName')} value={nome} onChange={(e) => setNome(e.target.value)} />

        {/* Grade de ícones predefinidos + opção de upload */}
        <div>
          <p className="mb-2 text-xs font-semibold text-ink-muted">
            {t('servicos.icon')}
          </p>
          <GradeBiblioteca
            tipo="icone"
            itens={ICONES_CATEGORIA}
            caminho={caminhoIconeCategoria}
            escolhido={usingImage ? null : iconeUrl}
            onEscolher={(c) => {
              setIconeUrl(c);
              setPreviewLocal(null);
              setUploadFile(null);
            }}
            inicio={
              <>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-xl border-2 transition',
                    usingImage
                      ? 'border-accent bg-primary text-white shadow-card'
                      : 'border-divider bg-bg-card text-primary hover:bg-bg'
                  )}
                  title={t('biblioteca.enviarPropria')}
                  aria-label={t('biblioteca.enviarPropria')}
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
              </>
            }
          />
          {(usingImage || !!iconeUrl) && (
            <button
              type="button"
              onClick={() => {
                setIconeUrl('');
                setPreviewLocal(null);
                setUploadFile(null);
              }}
              className="mt-2 text-xs font-semibold text-status-error hover:underline"
            >
              {t('servicos.removeImageUseDefault')}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
