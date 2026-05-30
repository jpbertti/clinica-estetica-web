import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { ProfissionalForm, type ProfissionalFormValues, type ProfissionalFormErrors } from './_ProfissionalForm';

export default function AdminAddProfissionalPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [values, setValues] = useState<ProfissionalFormValues>({
    nomeCompleto: '',
    email: '',
    password: '',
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
      toast.error('Imagem inválida.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Imagem muito grande (máx 5MB).');
      return;
    }
    setAvatarFile(file);
    const r = new FileReader();
    r.onload = (e) => setAvatarPreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const validate = (): ProfissionalFormErrors => {
    const errs: ProfissionalFormErrors = {};
    if (!values.nomeCompleto.trim()) errs.nomeCompleto = 'Este campo é obrigatório';
    else if (values.nomeCompleto.trim().length < 3) errs.nomeCompleto = 'Nome inválido.';

    if (!values.email.trim()) errs.email = 'Este campo é obrigatório';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errs.email = 'E-mail inválido.';

    if (!(values.password ?? '').trim()) errs.password = 'Este campo é obrigatório';
    else if ((values.password ?? '').length < 6) errs.password = 'Senha precisa ter ao menos 6 caracteres.';

    if (!values.cargo.trim()) errs.cargo = 'Este campo é obrigatório';
    else if (values.cargo.trim().length < 2) errs.cargo = 'Cargo inválido.';

    if (!values.telefone.trim()) errs.telefone = 'Este campo é obrigatório';
    else if (values.telefone.replace(/\D/g, '').length < 10) errs.telefone = 'Telefone inválido.';

    if (values.comissaoAgendamentosPercentual < 0 || values.comissaoAgendamentosPercentual > 100)
      errs.comissaoAgendamentosPercentual = 'Comissão fora do intervalo 0–100%.';
    if (values.comissaoProdutosPercentual < 0 || values.comissaoProdutosPercentual > 100)
      errs.comissaoProdutosPercentual = 'Comissão fora do intervalo 0–100%.';
    return errs;
  };

  const handleSave = async () => {
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      return;
    }
    if (!clinicaAtivaId) {
      toast.error('Selecione uma clínica.');
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.createWithAuth({
        clinicaId: clinicaAtivaId,
        nomeCompleto: values.nomeCompleto.trim(),
        email: values.email.trim(),
        password: values.password!,
        cargo: values.cargo.trim(),
        telefone: values.telefone.trim(),
        tipo: values.tipo,
        observacoesInternas: values.observacoesInternas.trim(),
        ativo: values.ativo,
        comissaoAgendamentosPercentual: values.comissaoAgendamentosPercentual,
        comissaoProdutosPercentual: values.comissaoProdutosPercentual,
        avatarFile,
      });
      toast.success('Profissional cadastrado com sucesso!');
      navigate('/admin/profissionais');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao cadastrar profissional.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Novo Profissional"
        subtitle="Cadastre um novo profissional no sistema"
      />

      <ProfissionalForm
        values={values}
        onChange={setValuesWithClear}
        mode="add"
        avatarPreview={avatarPreview}
        onAvatarPick={onAvatarPick}
        errors={errors}
      />

      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/profissionais')}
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
