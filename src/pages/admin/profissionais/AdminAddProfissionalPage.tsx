import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { planErrorMessage } from '@/features/flags/planErrors';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { useT } from '@/i18n';
import { ProfissionalForm, type ProfissionalFormValues, type ProfissionalFormErrors } from '@/components/admin/ProfissionalForm';
import { humanizeError } from '@/lib/errors';
import { atualizarTelas } from '@/lib/queryClient';
import { VoceAtende } from '@/features/equipe/VoceAtende';
import { incluirNaEquipe } from '@/features/equipe/incluirNaEquipe';
import { focarPrimeiroErro } from '@/lib/focarErro';

export default function AdminAddProfissionalPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const userEmail = useAuth((s) => s.userEmail);
  const [values, setValues] = useState<ProfissionalFormValues>({
    nomeCompleto: '',
    email: '',
    cargo: '',
    telefone: '',
    tipo: 'profissional',
    observacoesInternas: '',
    comissaoAgendamentosPercentual: 0,
    comissaoProdutosPercentual: 0,
    ativo: true,
  });
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ProfissionalFormErrors>({});

  const setValuesWithClear = (next: ProfissionalFormValues) => {
    // Limpa o erro do campo que mudou
    const changed: (keyof ProfissionalFormValues)[] = [];
    (Object.keys(next) as (keyof ProfissionalFormValues)[]).forEach((k) => {
      if (values[k] !== next[k]) changed.push(k);
    });
    if (changed.length) {
      setErrors((prev) => {
        const copy = { ...prev };
        changed.forEach((k) => delete copy[k]);
        return copy;
      });
    }
    setValues(next);
  };

  const onAvatarPick = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('profissionalForm.invalidImage'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('clienteNovo.imageTooBig'));
      return;
    }
    setAvatarFile(file);
    const r = new FileReader();
    r.onload = (e) => setAvatarPreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const validate = (): ProfissionalFormErrors => {
    const errs: ProfissionalFormErrors = {};
    if (!values.nomeCompleto.trim()) errs.nomeCompleto = t('comum.requiredField');
    else if (values.nomeCompleto.trim().length < 3) errs.nomeCompleto = t('procedimentoForm.invalidName');

    if (!values.email.trim()) errs.email = t('comum.requiredField');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errs.email = t('comum.invalidEmail');

    if (!values.cargo.trim()) errs.cargo = t('comum.requiredField');
    else if (values.cargo.trim().length < 2) errs.cargo = t('profissionalForm.invalidRole');

    if (!values.telefone.trim()) errs.telefone = t('comum.requiredField');
    else if (values.telefone.replace(/\D/g, '').length < 10) errs.telefone = t('comum.invalidPhone');

    if (values.comissaoAgendamentosPercentual < 0 || values.comissaoAgendamentosPercentual > 100)
      errs.comissaoAgendamentosPercentual = t('profissionalForm.commissionRange');
    if (values.comissaoProdutosPercentual < 0 || values.comissaoProdutosPercentual > 100)
      errs.comissaoProdutosPercentual = t('profissionalForm.commissionRange');
    return errs;
  };

  const voltar = () => navigate('/admin/profissionais');

  const handleSave = async () => {
    // O próprio e-mail: a conta já existe, basta passar a atender (T-52).
    if (userId && clinicaAtivaId && userEmail && values.email.trim().toLowerCase() === userEmail.toLowerCase()) {
      setSaving(true);
      if (await incluirNaEquipe(userId, clinicaAtivaId)) voltar();
      setSaving(false);
      return;
    }
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focarPrimeiroErro();
      return;
    }
    if (!clinicaAtivaId) {
      toast.error(t('procedimentoForm.selectClinic'));
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.createWithAuth({
        clinicaId: clinicaAtivaId,
        nomeCompleto: values.nomeCompleto.trim(),
        email: values.email.trim(),
        cargo: values.cargo.trim(),
        telefone: values.telefone.trim(),
        tipo: values.tipo,
        observacoesInternas: values.observacoesInternas.trim(),
        ativo: values.ativo,
        comissaoAgendamentosPercentual: values.comissaoAgendamentosPercentual,
        comissaoProdutosPercentual: values.comissaoProdutosPercentual,
        avatarFile,
      });
      void atualizarTelas();
      toast.success(t('profissionalForm.createdInvite', { email: values.email.trim() }));
      navigate('/admin/profissionais');
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e, t('profissionalForm.createError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/profissionais')} title={t('profissionalForm.newTitle')} />

      <VoceAtende onIncluida={voltar} />

      <ProfissionalForm
        values={values}
        onChange={setValuesWithClear}
        mode="add"
        avatarPreview={avatarPreview}
        onAvatarRemove={() => {
          setAvatarFile(null);
          setAvatarPreview(null);
        }}
        onAvatarPick={onAvatarPick}
        errors={errors}
      />

      <StickyActionBar>
        <Button variant="cancel"
          onClick={() => navigate('/admin/profissionais')}
          disabled={saving}
        >
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {t('profissionalForm.submit')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
