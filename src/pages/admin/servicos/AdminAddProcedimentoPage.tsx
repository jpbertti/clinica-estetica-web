import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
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
import { humanizeError } from '@/lib/errors';
import { atualizarTelas } from '@/lib/queryClient';
import { focarPrimeiroErro } from '@/lib/focarErro';

export default function AdminAddProcedimentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [values, setValues] = useState<ProcedimentoFormValues>(() => buildProcedimentoInitial());
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProcedimentoErrors>({});
  const receita = useReceitaServico(null);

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
      let imagemUrl: string | null = values.imagemUrl;
      if (imageFile) {
        imagemUrl = await servicesRepo.uploadServiceImage(clinicaAtivaId!, imageFile);
      }
      if (!clinicaAtivaId) {
        toast.error(t('procedimentoForm.selectClinic'));
        return;
      }
      const novo = await servicesRepo.create(clinicaAtivaId, {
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
      await receita.gravar(novo.id, t);
      void atualizarTelas();
      toast.success(t('procedimentoForm.registered'));
      navigate('/admin/servicos');
    } catch (e) {
      toast.error(humanizeError(e, t('procedimentoForm.createError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/servicos')} title={t('painel.newProcedure')} />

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
          {t('procedimentoForm.submit')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
