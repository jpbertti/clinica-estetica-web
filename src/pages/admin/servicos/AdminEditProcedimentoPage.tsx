import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import type { ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { ReceitaInsumos } from '@/features/insumos/ReceitaInsumos';
import { useReceitaServico } from '@/features/insumos/useReceitaServico';
import {
  ProcedimentoForm,
  buildProcedimentoInitial,
  validateProcedimentoFields,
  type ProcedimentoErrors,
  type ProcedimentoFormValues,
} from '@/components/admin/ProcedimentoForm';
import { useAuth } from '@/stores/auth';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { focarPrimeiroErro } from '@/lib/focarErro';

interface LocationState {
  procedure?: ServiceModel;
}

export default function AdminEditProcedimentoPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const navigate = useNavigate();
  const t = useT();
  const { id = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };

  const [values, setValues] = useState<ProcedimentoFormValues | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProcedimentoErrors>({});
  const receita = useReceitaServico(id || null);

  const carregar = useEvento(() => {
    (async () => {
      let model: ServiceModel | null = state?.procedure ?? null;
      if (!model && id) {
        try {
          model = await servicesRepo.getById(id);
        } catch (e) {
          toast.error(humanizeError(e, t('procedimentoForm.loadError')));
        }
      }
      if (!model) {
        toast.error(t('procedimentoForm.notFound'));
        navigate('/admin/servicos');
        return;
      }
      setValues(buildProcedimentoInitial(model));
    })();
  });
  useEffect(() => carregar(), [id, carregar]);

  const onImageFile = (file: File | null) => {
    // null: a foto veio da biblioteca (o caminho já está em values.imagemUrl).
    if (!file) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error(t('procedimentoForm.invalidImage'));
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  if (!values) return <Loading variant="formulario" linhas={4} />;

  const handleSave = async () => {
    const fieldErrors = validateProcedimentoFields(values, t);
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      focarPrimeiroErro();
      return;
    }
    if (values.precoPromocional != null && values.precoPromocional >= values.preco) {
      toast.error(t('procedimentoForm.promoLessThanPrice'));
      focarPrimeiroErro();
      return;
    }
    if (receita.temErro) {
      toast.error(t('insumos.receita.confira'));
      focarPrimeiroErro();
      return;
    }
    setSaving(true);
    try {
      let imagemUrl: string | null | undefined = values.imagemUrl;
      if (imageFile) {
        imagemUrl = await servicesRepo.uploadServiceImage(clinicaAtivaId!, imageFile);
      }
      await servicesRepo.update(id, {
        nome: values.nome.trim(),
        descricao: values.descricao.trim() || null,
        preco: values.preco,
        precoPromocional: values.precoPromocional,
        duracaoMinutos: values.duracaoMinutos,
        categoriaId: values.categoriaId || null,
        imagemUrl,
        ativo: values.ativo,
        dataInicioPromocao: values.dataInicioPromocao,
        dataFimPromocao: values.dataFimPromocao,
        retornoDias: values.retornoDias,
      });
      await receita.gravar(id, t);
      void atualizarTelas();
      toast.success(t('procedimentoForm.updated'));
      navigate('/admin/servicos');
    } catch (e) {
      toast.error(humanizeError(e, t('comum.updateError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/servicos')} title={t('procedimentoForm.editTitle')} subtitle={values.nome} />

      <ProcedimentoForm
        values={values}
        onChange={setValues}
        imageFile={imageFile}
        onImageFile={onImageFile}
        imagePreview={imagePreview}
        errors={errors}
        clearError={(field) => setErrors((p) => ({ ...p, [field]: undefined }))}
      />

      <ReceitaInsumos itens={receita.itens} onChange={receita.mudar} preco={values.precoPromocional ?? values.preco} />

      <StickyActionBar>
        <Button variant="cancel"
          onClick={() => navigate('/admin/servicos')}
          disabled={saving}
        >
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {t('comum.saveChanges')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
