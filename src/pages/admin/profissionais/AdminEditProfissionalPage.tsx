import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Layers, Save, Sparkles, Utensils } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { ProfissionalForm, type ProfissionalFormValues } from './_ProfissionalForm';

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminEditProfissionalPage() {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId } = useAuth();
  const initial = state?.professional;

  const [values, setValues] = useState<ProfissionalFormValues | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initial) {
      toast.error('Profissional não encontrado.');
      navigate('/admin/profissionais');
      return;
    }
    setValues({
      nomeCompleto: initial.nomeCompleto,
      email: initial.email ?? '',
      cargo: initial.cargo ?? '',
      telefone: initial.telefone ?? '',
      tipo:
        initial.tipo === 'admin' || initial.tipo === 'administrador' ? 'admin' : 'profissional',
      observacoesInternas: initial.observacoesInternas ?? '',
      comissaoAgendamentosPercentual: Number(initial.comissaoAgendamentosPercentual ?? 0),
      comissaoProdutosPercentual: Number(initial.comissaoProdutosPercentual ?? 0),
      ativo: initial.ativo !== false,
    });
    setAvatarPreview(initial.avatarUrl ?? null);
  }, [initial?.id]);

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

  if (!initial || !values) return <Loading />;

  const isSelf = userId === initial.id;
  const wasAdmin = initial.tipo === 'admin' || initial.tipo === 'administrador';
  const lockTipoIfAdmin = isSelf && wasAdmin;

  const validate = (): string | null => {
    if (values.nomeCompleto.trim().length < 3) return 'Nome inválido.';
    if (values.cargo.trim().length < 2) return 'Cargo inválido.';
    if (values.telefone.replace(/\D/g, '').length < 10) return 'Telefone inválido.';
    if (lockTipoIfAdmin && values.tipo === 'profissional')
      return 'Você não pode remover sua própria permissão de Administrador.';
    if (values.comissaoAgendamentosPercentual < 0 || values.comissaoAgendamentosPercentual > 100)
      return 'Comissão de agenda fora do intervalo 0–100%.';
    if (values.comissaoProdutosPercentual < 0 || values.comissaoProdutosPercentual > 100)
      return 'Comissão de produtos fora do intervalo 0–100%.';
    return null;
  };

  const handleSave = async () => {
    const err = validate();
    if (err) {
      toast.error(err);
      return;
    }
    setSaving(true);
    try {
      let avatarUrl: string | undefined;
      if (avatarFile) {
        avatarUrl = await professionalsRepo.uploadAvatar(initial.id, avatarFile);
      }
      await professionalsRepo.update(initial.id, {
        nomeCompleto: values.nomeCompleto.trim(),
        cargo: values.cargo.trim(),
        telefone: values.telefone.trim(),
        tipo: values.tipo,
        observacoesInternas: values.observacoesInternas.trim(),
        ativo: values.ativo,
        comissaoAgendamentosPercentual: values.comissaoAgendamentosPercentual,
        comissaoProdutosPercentual: values.comissaoProdutosPercentual,
        ...(avatarUrl ? { avatarUrl } : {}),
      });
      toast.success('Profissional atualizado.');
      navigate('/admin/profissionais');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Editar Profissional"
        subtitle={initial.nomeCompleto}
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/admin/profissionais')}
          >
            Voltar
          </Button>
        }
      />

      <ProfissionalForm
        values={values}
        onChange={setValues}
        mode="edit"
        emailReadonly
        lockTipoIfAdmin={lockTipoIfAdmin}
        avatarPreview={avatarPreview}
        onAvatarPick={onAvatarPick}
      />

      {/* Atalhos para vínculos */}
      <Card className="mt-6">
        <p className="mb-3 font-display text-lg text-primary">Vínculos e horários</p>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <Button
            variant="outline"
            leftIcon={<Sparkles className="h-4 w-4" />}
            onClick={() => navigate('/admin/profissionais/vincular', { state: { professional: initial } })}
          >
            Vincular serviços
          </Button>
          <Button
            variant="outline"
            leftIcon={<Layers className="h-4 w-4" />}
            onClick={() =>
              navigate(`/admin/profissionais/vincular-pacotes/${initial.id}`, {
                state: { professional: initial },
              })
            }
          >
            Vincular pacotes
          </Button>
          <Button
            variant="outline"
            leftIcon={<Utensils className="h-4 w-4" />}
            onClick={() => navigate(`/admin/profissionais/almoco/${initial.id}`)}
          >
            Horário de almoço
          </Button>
        </div>
      </Card>

      <div className="mt-6 flex justify-end gap-3">
        <Button variant="text" onClick={() => navigate('/admin/profissionais')} disabled={saving}>
          Cancelar
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          Salvar alterações
        </Button>
      </div>
    </div>
  );
}
