import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import type { ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import {
  ProcedimentoForm,
  buildProcedimentoInitial,
  validateProcedimentoFields,
  type ProcedimentoErrors,
  type ProcedimentoFormValues,
} from './_ProcedimentoForm';

interface LocationState {
  procedure?: ServiceModel;
}

export default function AdminEditProcedimentoPage() {
  const navigate = useNavigate();
  const { id = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };

  const [values, setValues] = useState<ProcedimentoFormValues | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProcedimentoErrors>({});

  useEffect(() => {
    (async () => {
      let model: ServiceModel | null = state?.procedure ?? null;
      if (!model && id) {
        try {
          model = await servicesRepo.getById(id);
        } catch (e: any) {
          toast.error(e?.message ?? 'Erro ao carregar procedimento.');
        }
      }
      if (!model) {
        toast.error('Procedimento não encontrado.');
        navigate('/admin/servicos');
        return;
      }
      setValues(buildProcedimentoInitial(model));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Imagem inválida.');
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  if (!values) return <Loading />;

  const handleSave = async () => {
    const fieldErrors = validateProcedimentoFields(values);
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    if (values.precoPromocional != null && values.precoPromocional >= values.preco) {
      toast.error('Preço promocional deve ser menor que o preço normal.');
      return;
    }
    setSaving(true);
    try {
      let imagemUrl: string | null | undefined = values.imagemUrl;
      if (imageFile) {
        imagemUrl = await servicesRepo.uploadServiceImage(imageFile);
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
      });
      toast.success('Procedimento atualizado.');
      navigate('/admin/servicos');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Editar Procedimento" subtitle={values.nome} />

      <ProcedimentoForm
        values={values}
        onChange={setValues}
        imageFile={imageFile}
        onImageFile={onImageFile}
        imagePreview={imagePreview}
        errors={errors}
        clearError={(field) => setErrors((p) => ({ ...p, [field]: undefined }))}
      />

      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/servicos')}
          disabled={saving}
          className="text-accent hover:bg-accent/10"
        >
          Cancelar
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          Salvar alterações
        </Button>
      </div>
    </div>
  );
}
