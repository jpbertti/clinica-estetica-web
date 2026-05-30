import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import {
  ProcedimentoForm,
  buildProcedimentoInitial,
  validateProcedimentoFields,
  type ProcedimentoErrors,
  type ProcedimentoFormValues,
} from './_ProcedimentoForm';

export default function AdminAddProcedimentoPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [values, setValues] = useState<ProcedimentoFormValues>(() => buildProcedimentoInitial());
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProcedimentoErrors>({});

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
      let imagemUrl: string | null = null;
      if (imageFile) {
        imagemUrl = await servicesRepo.uploadServiceImage(imageFile);
      }
      if (!clinicaAtivaId) {
        toast.error('Selecione uma clínica.');
        return;
      }
      await servicesRepo.create(clinicaAtivaId, {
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
      toast.success('Procedimento cadastrado.');
      navigate('/admin/servicos');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao cadastrar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Novo Procedimento" />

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
          Cadastrar
        </Button>
      </div>
    </div>
  );
}
