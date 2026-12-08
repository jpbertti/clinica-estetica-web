/**
 * Formulário compartilhado por AdminAdd/EditProfissionalPage. Campos comuns,
 * só a senha + e-mail mudam (add: editáveis; edit: e-mail readonly, sem senha).
 */
import { useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  Eye,
  EyeOff,
  Key,
  Mail,
  Percent,
  Phone,
  User as UserIcon,
} from 'lucide-react';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Input';
import { mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';

/** Porcentagem com 2 casas, digitada da direita para a esquerda (1 → 0,01 → 0,12 → 1,23). */
function percentFromInput(raw: string): number {
  const digits = raw.replace(/\D/g, '').slice(0, 5);
  return digits ? parseInt(digits, 10) / 100 : 0;
}
function percentToInput(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface ProfissionalFormValues {
  nomeCompleto: string;
  email: string;
  password?: string;
  cargo: string;
  telefone: string;
  tipo: 'profissional' | 'admin';
  observacoesInternas: string;
  comissaoAgendamentosPercentual: number;
  comissaoProdutosPercentual: number;
  ativo: boolean;
}

export type ProfissionalFormErrors = Partial<Record<keyof ProfissionalFormValues, string>>;

interface Props {
  values: ProfissionalFormValues;
  onChange: (next: ProfissionalFormValues) => void;
  mode: 'add' | 'edit';
  /** No edit, e-mail é readonly. */
  emailReadonly?: boolean;
  /** No edit, se este profissional é o usuário logado: bloqueia rebaixar tipo. */
  lockTipoIfAdmin?: boolean;
  /** Preview do avatar (URL atual ou data URL). */
  avatarPreview: string | null;
  onAvatarPick: (file: File | null) => void;
  /** Erros de validação por campo. */
  errors?: ProfissionalFormErrors;
}

export function ProfissionalForm({
  values,
  onChange,
  mode,
  emailReadonly,
  lockTipoIfAdmin,
  avatarPreview,
  onAvatarPick,
  errors,
}: Props) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [showPwd, setShowPwd] = useState(false);

  const update = (patch: Partial<ProfissionalFormValues>) => onChange({ ...values, ...patch });

  return (
    <div className="flex flex-col gap-8">
      {/* Foto: opcional, numa linha. Na edição, o nome fica ao lado. */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="relative shrink-0"
          aria-label={t('clienteNovo.choosePhoto')}
        >
          <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-soft-green">
            {avatarPreview ? (
              <img loading="lazy" decoding="async" src={avatarPreview} alt="" className="h-full w-full object-cover" />
            ) : (
              <UserIcon className="h-8 w-8 text-primary" />
            )}
          </span>
          <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-accent text-white">
            <Camera className="h-4 w-4" />
          </span>
        </button>
        <div className="min-w-0">
          {mode === 'edit' && values.nomeCompleto && (
            <p className="truncate text-base font-semibold text-primary">{values.nomeCompleto}</p>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
          >
            {avatarPreview ? t('formulario.changePhoto') : t('clienteNovo.choosePhoto')}
          </button>
          {mode === 'add' && <p className="text-sm text-ink-muted">{t('formulario.optional')}</p>}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onAvatarPick(e.target.files?.[0] ?? null)}
        />
      </div>

      <section>
        <p className="eyebrow">{t('profissionalForm.dataEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissional.perfil.personalData')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <Input
            label={t('profissional.perfil.fullName')}
            value={values.nomeCompleto}
            autoComplete="name"
            onChange={(e) => update({ nomeCompleto: e.target.value })}
            placeholder={t('profissionalForm.namePlaceholder')}
            leftIcon={<UserIcon className="h-4 w-4" />}
            error={errors?.nomeCompleto}
          />
          <Input
            label={t('profissional.perfil.role')}
            value={values.cargo}
            onChange={(e) => update({ cargo: e.target.value })}
            leftIcon={<Briefcase className="h-4 w-4" />}
            placeholder={t('profissionalForm.rolePlaceholder')}
            error={errors?.cargo}
          />
          <Input
            label={t('profissional.perfil.phone')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={values.telefone}
            onChange={(e) => update({ telefone: mascaraTelefone(e.target.value) })}
            leftIcon={<Phone className="h-4 w-4" />}
            placeholder="(11) 98765-4321"
            error={errors?.telefone}
          />
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('profissionalForm.accessEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissionalForm.accessTitle')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <Input
            label={t('profissionalForm.corporateEmail')}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => update({ email: e.target.value })}
            placeholder={t('profissionalForm.emailPlaceholder')}
            leftIcon={<Mail className="h-4 w-4" />}
            disabled={emailReadonly}
            hint={emailReadonly ? t('profissionalForm.emailReadonly') : undefined}
            error={errors?.email}
          />
          {mode === 'add' && (
            <Input
              label={t('clienteNovo.accessPassword')}
              type={showPwd ? 'text' : 'password'}
              autoComplete="new-password"
              value={values.password ?? ''}
              onChange={(e) => update({ password: e.target.value })}
              leftIcon={<Key className="h-4 w-4" />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? t('profissionalForm.hidePwd') : t('profissionalForm.showPwd')}
                  className="pointer-events-auto text-ink-muted"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
              error={errors?.password}
            />
          )}
          <div>
            <label className="label" htmlFor="proff-tipo">{t('profissionalForm.permissionLevel')}</label>
            <select
              id="proff-tipo"
              value={values.tipo}
              onChange={(e) => update({ tipo: e.target.value as 'profissional' | 'admin' })}
              className="input-field"
              disabled={lockTipoIfAdmin}
            >
              <option value="profissional">{t('comum.profissional')}</option>
              <option value="admin">{t('papel.admin')}</option>
            </select>
            {lockTipoIfAdmin && (
              <p className="mt-1 text-xs text-ink-muted">{t('profissionalForm.cantDemoteSelf')}</p>
            )}
          </div>
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('profissionalForm.commEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissionalForm.commTitle')}</h2>
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
          <Input
            label={t('profissionalForm.commissionAgenda')}
            type="text"
            inputMode="numeric"
            className="num"
            value={percentToInput(values.comissaoAgendamentosPercentual)}
            onChange={(e) =>
              update({
                comissaoAgendamentosPercentual: percentFromInput(e.target.value),
              })
            }
            rightIcon={<Percent className="h-4 w-4" />}
          />
          <Input
            label={t('profissionalForm.commissionProducts')}
            type="text"
            inputMode="numeric"
            className="num"
            value={percentToInput(values.comissaoProdutosPercentual)}
            onChange={(e) =>
              update({
                comissaoProdutosPercentual: percentFromInput(e.target.value),
              })
            }
            rightIcon={<Percent className="h-4 w-4" />}
          />
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('clienteNovo.notesEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissionalForm.internalNotes')}</h2>
        <div className="rounded-2xl bg-bg-card p-4 shadow-card">
          <textarea
            value={values.observacoesInternas}
            onChange={(e) => update({ observacoesInternas: e.target.value })}
            rows={3}
            aria-label={t('profissionalForm.internalNotes')}
            className="input-field resize-none"
            placeholder={t('profissionalForm.notesPlaceholder')}
          />
        </div>
      </section>

      {/* Ativo: interruptor numa linha, com o efeito explicado */}
      <button
        type="button"
        role="switch"
        aria-checked={values.ativo}
        onClick={() => update({ ativo: !values.ativo })}
        className="flex w-full items-center gap-3 rounded-2xl bg-bg-card p-4 text-left shadow-card"
      >
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-primary">{t('profissionalForm.activeProfessional')}</p>
          <p className="text-sm text-ink-muted">{values.ativo ? t('profissionalForm.activeOn') : t('profissionalForm.inactiveHint')}</p>
        </div>
        <ToggleTrack checked={values.ativo} />
      </button>
    </div>
  );
}
