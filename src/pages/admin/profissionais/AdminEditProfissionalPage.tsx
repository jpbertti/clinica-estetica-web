import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronRight, Save } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { ProfissionalForm, type ProfissionalFormValues, type ProfissionalFormErrors } from '@/components/admin/ProfissionalForm';
import {
  PERMISSOES_PROFISSIONAL,
  type PermissaoProfissional,
} from '@/features/permissoes/permissoes';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Brilho = iconeSistema('brilho');
const Pacotes = iconeSistema('vazio-pacotes');
const HorarioAlmoco = iconeSistema('horario-almoco');

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminEditProfissionalPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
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

  const carregar = useEvento(() => {
    if (!initial) {
      toast.error(t('profissionalForm.notFound'));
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
  });
  useEffect(() => carregar(), [initial?.id, carregar]);

  // Carrega as permissões do profissional nesta clínica. Salvar antes de ler apagaria todas.
  const [permissoesLidas, setPermissoesLidas] = useState(false);
  useEffect(() => {
    if (!initial?.id || !clinicaAtivaId) return;
    let cancel = false;
    professionalsRepo
      .getPermissoes(initial.id, clinicaAtivaId)
      .then((p) => { if (!cancel) { setPermissoes(p ?? {}); setPermissoesLidas(true); } })
      .catch((e: unknown) => { if (!cancel) falhou(e); });
    return () => { cancel = true; };
  }, [initial?.id, clinicaAtivaId, falhou]);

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

  if (!initial || !values || (clinicaAtivaId && !permissoesLidas)) return <Loading variant="formulario" linhas={4} />;

  const isSelf = userId === initial.id;
  const wasAdmin = initial.tipo === 'admin' || initial.tipo === 'administrador';
  const lockTipoIfAdmin = isSelf && wasAdmin;

  const OBRIGATORIO = t('comum.requiredField');

  /** Monta o mapa de erros por campo (vazios obrigatórios + formatos). */
  const buildErrors = (): ProfissionalFormErrors => {
    const e: ProfissionalFormErrors = {};
    if (!values.nomeCompleto.trim()) e.nomeCompleto = OBRIGATORIO;
    else if (values.nomeCompleto.trim().length < 3) e.nomeCompleto = t('clienteNovo.nameShort');
    if (!values.cargo.trim()) e.cargo = OBRIGATORIO;
    else if (values.cargo.trim().length < 2) e.cargo = t('profissionalForm.invalidRole');
    if (!values.telefone.trim()) e.telefone = OBRIGATORIO;
    else if (values.telefone.replace(/\D/g, '').length < 10) e.telefone = t('comum.invalidPhone');
    return e;
  };

  const handleSave = async () => {
    const fieldErrors = buildErrors();
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      focarPrimeiroErro();
      return;
    }
    if (lockTipoIfAdmin && values.tipo === 'profissional') {
      toast.error(t('profissionalForm.cantRemoveOwnAdmin'));
      return;
    }
    if (values.comissaoAgendamentosPercentual < 0 || values.comissaoAgendamentosPercentual > 100) {
      toast.error(t('profissionalForm.commissionRange'));
      return;
    }
    if (values.comissaoProdutosPercentual < 0 || values.comissaoProdutosPercentual > 100) {
      toast.error(t('profissionalForm.commissionRange'));
      return;
    }
    setSaving(true);
    try {
      // Foto nova: envia. Foto tirada (sem prévia): grava vazio. Senão, não mexe.
      let avatarUrl: string | null | undefined;
      if (avatarFile) {
        avatarUrl = await professionalsRepo.uploadAvatar(clinicaAtivaId!, avatarFile);
      } else if (!avatarPreview && initial.avatarUrl) {
        avatarUrl = null;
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
        ...(avatarUrl !== undefined ? { avatarUrl } : {}),
      }, clinicaAtivaId ?? undefined);
      // Permissões só se aplicam a profissional (admin tem tudo) e com clínica ativa.
      if (values.tipo === 'profissional' && clinicaAtivaId) {
        await professionalsRepo.setPermissoes(initial.id, clinicaAtivaId, permissoes);
      }
      void atualizarTelas();
      toast.success(t('profissionalForm.updated'));
      navigate('/admin/profissionais');
    } catch (e) {
      toast.error(humanizeError(e, t('profissionalForm.updateError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/profissionais')} title={t('profissionalForm.editTitle')} />

      <ProfissionalForm
        values={values}
        onChange={handleChange}
        mode="edit"
        emailReadonly
        lockTipoIfAdmin={lockTipoIfAdmin}
        avatarPreview={avatarPreview}
        onAvatarRemove={() => {
          setAvatarFile(null);
          setAvatarPreview(null);
        }}
        onAvatarPick={onAvatarPick}
        errors={errors}
      />

      {/* Permissões (só para profissional; admin tem acesso total) */}
      {values.tipo === 'profissional' && (
        <section className="mt-8">
          <p className="eyebrow">{t('profissionalForm.permsEyebrow')}</p>
          <h2 className="mb-1 font-display text-xl font-bold text-primary md:text-2xl">{t('profissionalForm.permsTitle')}</h2>
          <p className="mb-4 text-sm text-ink-muted">{t('profissionalForm.permsDesc')}</p>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {PERMISSOES_PROFISSIONAL.map((p) => {
              const checked = !!permissoes[p.key];
              return (
                <li key={p.key}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() =>
                      setPermissoes((prev) => ({
                        ...prev,
                        [p.key as PermissaoProfissional]: !checked,
                      }))
                    }
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-primary">{p.label}</span>
                      <span className="block text-sm text-ink-muted">{p.descricao}</span>
                    </span>
                    <ToggleTrack checked={checked} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Atalhos para vínculos: lista com seta, não três botões de contorno */}
      <section className="mt-8">
        <p className="eyebrow">{t('profissionalForm.linksEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissionalForm.linksHours')}</h2>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {[
            { icon: <Brilho />, label: t('profissionaisAdmin.linkServices'), go: () => navigate(`/admin/profissionais/vincular/${initial.id}`, { state: { professional: initial } }) },
            { icon: <Pacotes />, label: t('profissionaisAdmin.linkPackages'), go: () => navigate(`/admin/profissionais/vincular-pacotes/${initial.id}`, { state: { professional: initial } }) },
            { icon: <HorarioAlmoco />, label: t('profissionaisAdmin.lunchTime'), go: () => navigate(`/admin/profissionais/almoco/${initial.id}`) },
          ].map((l) => (
            <li key={l.label}>
              <button
                type="button"
                onClick={l.go}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
              >
                <span className="rounded-full bg-soft-green p-2 text-primary">{l.icon}</span>
                <span className="flex-1 text-base font-semibold text-primary">{l.label}</span>
                <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <StickyActionBar>
        <Button variant="cancel"
          onClick={() => navigate('/admin/profissionais')}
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
