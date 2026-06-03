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
import { ProfissionalForm, type ProfissionalFormValues, type ProfissionalFormErrors } from './_ProfissionalForm';
import {
  PERMISSOES_PROFISSIONAL,
  type PermissaoProfissional,
} from '@/features/permissoes/permissoes';

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminEditProfissionalPage() {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();
  const initial = state?.professional;

  const [values, setValues] = useState<ProfissionalFormValues | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [permissoes, setPermissoes] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<ProfissionalFormErrors>({});

  // Atualiza os valores e limpa o erro dos campos que passaram a ter conteúdo.
  const handleChange = (next: ProfissionalFormValues) => {
    setValues(next);
    setErrors((prev) => {
      const cleared = { ...prev };
      (Object.keys(cleared) as (keyof ProfissionalFormValues)[]).forEach((k) => {
        if (String(next[k] ?? '').trim()) delete cleared[k];
      });
      return cleared;
    });
  };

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

  // Carrega as permissões do profissional nesta clínica.
  useEffect(() => {
    if (!initial?.id || !clinicaAtivaId) return;
    let cancel = false;
    professionalsRepo
      .getPermissoes(initial.id, clinicaAtivaId)
      .then((p) => { if (!cancel) setPermissoes(p ?? {}); })
      .catch(() => { /* mantém vazio */ });
    return () => { cancel = true; };
  }, [initial?.id, clinicaAtivaId]);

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

  const OBRIGATORIO = 'Esse campo é obrigatório.';

  /** Monta o mapa de erros por campo (vazios obrigatórios + formatos). */
  const buildErrors = (): ProfissionalFormErrors => {
    const e: ProfissionalFormErrors = {};
    if (!values.nomeCompleto.trim()) e.nomeCompleto = OBRIGATORIO;
    else if (values.nomeCompleto.trim().length < 3) e.nomeCompleto = 'Nome muito curto.';
    if (!values.cargo.trim()) e.cargo = OBRIGATORIO;
    else if (values.cargo.trim().length < 2) e.cargo = 'Cargo inválido.';
    if (!values.telefone.trim()) e.telefone = OBRIGATORIO;
    else if (values.telefone.replace(/\D/g, '').length < 10) e.telefone = 'Telefone inválido.';
    return e;
  };

  const handleSave = async () => {
    const fieldErrors = buildErrors();
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    if (lockTipoIfAdmin && values.tipo === 'profissional') {
      toast.error('Você não pode remover sua própria permissão de Administrador.');
      return;
    }
    if (values.comissaoAgendamentosPercentual < 0 || values.comissaoAgendamentosPercentual > 100) {
      toast.error('Comissão de agenda fora do intervalo 0–100%.');
      return;
    }
    if (values.comissaoProdutosPercentual < 0 || values.comissaoProdutosPercentual > 100) {
      toast.error('Comissão de produtos fora do intervalo 0–100%.');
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
      // Permissões só se aplicam a profissional (admin tem tudo) e com clínica ativa.
      if (values.tipo === 'profissional' && clinicaAtivaId) {
        await professionalsRepo.setPermissoes(initial.id, clinicaAtivaId, permissoes);
      }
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
        onChange={handleChange}
        mode="edit"
        emailReadonly
        lockTipoIfAdmin={lockTipoIfAdmin}
        avatarPreview={avatarPreview}
        onAvatarPick={onAvatarPick}
        errors={errors}
      />

      {/* Permissões (só para profissional; admin tem acesso total) */}
      {values.tipo === 'profissional' && (
        <Card className="mt-6">
          <p className="font-display text-lg text-primary">Permissões do profissional</p>
          <p className="mb-3 text-xs text-ink-muted">
            Defina o que este profissional pode acessar nesta clínica. Administradores têm
            acesso total automaticamente.
          </p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {PERMISSOES_PROFISSIONAL.map((p) => {
              const checked = !!permissoes[p.key];
              return (
                <label
                  key={p.key}
                  className="flex items-start gap-3 rounded-lg border border-divider bg-white p-3 hover:bg-bg"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setPermissoes((prev) => ({
                        ...prev,
                        [p.key as PermissaoProfissional]: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span className="text-sm">
                    <span className="font-semibold text-ink">{p.label}</span>
                    <span className="block text-xs text-ink-muted">{p.descricao}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </Card>
      )}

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
        <Button
          variant="text"
          className="bg-transparent text-accent hover:bg-accent/10"
          onClick={() => navigate('/admin/profissionais')}
          disabled={saving}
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
