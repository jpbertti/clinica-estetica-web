import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { servicesRepo } from '@/repositories/services';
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
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { soOQueMudou } from '@/utils/soOQueMudou';

const dadosDoServico = (v: ProcedimentoFormValues) => ({
  nome: v.nome.trim(),
  descricao: v.descricao.trim() || null,
  preco: v.preco,
  precoPromocional: v.precoPromocional,
  duracaoMinutos: v.duracaoMinutos,
  categoriaId: v.categoriaId || null,
  imagemUrl: v.imagemUrl as string | null | undefined,
  ativo: v.ativo,
  dataInicioPromocao: v.dataInicioPromocao,
  dataFimPromocao: v.dataFimPromocao,
  retornoDias: v.retornoDias,
});

export default function AdminEditProcedimentoPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const navigate = useNavigate();
  const t = useT();
  const { id = '' } = useParams<{ id: string }>();
  const falhou = useFalhaAoCarregar();

  const [values, setValues] = useState<ProcedimentoFormValues | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProcedimentoErrors>({});
  const receita = useReceitaServico(id || null);

  const lido = useRef<ProcedimentoFormValues | null>(null);

  // Lê do banco ao abrir: o que vem da lista pode ser de antes de outra pessoa salvar (T-21).
  const carregar = useEvento(async () => {
    try {
      const model = await servicesRepo.getById(id);
      if (!model) {
        toast.error(t('procedimentoForm.notFound'));
        navigate('/admin/servicos', { replace: true });
        return;
      }
      lido.current = buildProcedimentoInitial(model);
      setValues(lido.current);
    } catch (e) {
      falhou(e);
    }
  });
  useEffect(() => {
    void carregar();
  }, [id, carregar]);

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
      const mudou = soOQueMudou(dadosDoServico(lido.current ?? values), { ...dadosDoServico(values), imagemUrl });
      if (Object.keys(mudou).length > 0) await servicesRepo.update(id, mudou);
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
