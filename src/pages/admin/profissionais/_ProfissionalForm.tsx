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
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { phoneMask } from '@/utils/format';
import { useT } from '@/i18n';

/** Máscara "0,00" — digitação da direita para a esquerda (em centésimos). */
function formatCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '0,00';
  return (parseInt(digits, 10) / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function parseCurrency(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) / 100 : 0;
}
function numberToCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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
    <div className="grid gap-6 md:grid-cols-3">
      {/* Coluna esquerda: foto + observações */}
      <div className="flex flex-col gap-4 md:col-span-1">
      <Card className="flex flex-col items-center">
        <div className="relative">
          <div className="h-32 w-32 overflow-hidden rounded-full border-4 border-white shadow-elev">
            {avatarPreview ? (
              <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-soft-green">
                <UserIcon className="h-12 w-12 text-primary" />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90"
          >
            <Camera className="h-4 w-4" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onAvatarPick(e.target.files?.[0] ?? null)}
          />
        </div>
        <p className="mt-4 text-center text-xs text-ink-muted">{t('proff.touchToChangePhoto')}</p>

        <div className="mt-6 w-full rounded-lg bg-bg px-4 py-3">
          <label className="flex items-center justify-between text-sm">
            <span className="font-semibold text-primary">{t('proff.activeProfessional')}</span>
            <input
              type="checkbox"
              checked={values.ativo}
              onChange={(e) => update({ ativo: e.target.checked })}
              className="h-5 w-5 accent-primary"
            />
          </label>
          <p className="mt-1 text-xs text-ink-muted">
            {t('proff.inactiveHint')}
          </p>
        </div>
      </Card>

        <Card className="flex flex-1 flex-col">
          <h3 className="mb-3 font-display text-lg text-primary">{t('proff.internalNotes')}</h3>
          <textarea
            value={values.observacoesInternas}
            onChange={(e) => update({ observacoesInternas: e.target.value })}
            className="input-field flex-1 resize-none"
            placeholder={t('proff.notesPlaceholder')}
          />
        </Card>
      </div>

      <div className="space-y-4 md:col-span-2">
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('prof.perfil.personalData')}</h3>
          <div className="space-y-3">
            <Input
              label={t('prof.perfil.fullName')}
              value={values.nomeCompleto}
              onChange={(e) => update({ nomeCompleto: e.target.value })}
              placeholder={t('proff.namePlaceholder')}
              leftIcon={<UserIcon className="h-4 w-4" />}
              error={errors?.nomeCompleto}
            />
            <Input
              label={t('proff.corporateEmail')}
              type="email"
              value={values.email}
              onChange={(e) => update({ email: e.target.value })}
              placeholder={t('proff.emailPlaceholder')}
              leftIcon={<Mail className="h-4 w-4" />}
              disabled={emailReadonly}
              hint={emailReadonly ? t('proff.emailReadonly') : undefined}
              error={errors?.email}
            />
            {mode === 'add' && (
              <Input
                label={t('cliadd.accessPassword')}
                type={showPwd ? 'text' : 'password'}
                value={values.password ?? ''}
                onChange={(e) => update({ password: e.target.value })}
                leftIcon={<Key className="h-4 w-4" />}
                rightIcon={
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="pointer-events-auto text-ink-muted"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
                error={errors?.password}
              />
            )}
            <Input
              label={t('prof.perfil.role')}
              value={values.cargo}
              onChange={(e) => update({ cargo: e.target.value })}
              leftIcon={<Briefcase className="h-4 w-4" />}
              placeholder={t('proff.rolePlaceholder')}
              error={errors?.cargo}
            />
            <Input
              label={t('prof.perfil.phone')}
              value={values.telefone}
              onChange={(e) => update({ telefone: phoneMask(e.target.value) })}
              leftIcon={<Phone className="h-4 w-4" />}
              placeholder="(00) 00000-0000"
              error={errors?.telefone}
            />
          </div>
        </Card>

        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('proff.permissionsCommissions')}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{t('proff.permissionLevel')}</label>
              <select
                value={values.tipo}
                onChange={(e) => update({ tipo: e.target.value as 'profissional' | 'admin' })}
                className="input-field"
                disabled={lockTipoIfAdmin}
              >
                <option value="profissional">{t('common.profissional')}</option>
                <option value="admin">{t('papel.admin')}</option>
              </select>
              {lockTipoIfAdmin && (
                <p className="mt-1 text-xs text-status-warning">
                  {t('proff.cantDemoteSelf')}
                </p>
              )}
            </div>
            <div className={cn('grid grid-cols-2 gap-3', 'md:col-span-1')}>
              <Input
                label={t('proff.commissionAgenda')}
                type="text"
                inputMode="numeric"
                value={numberToCurrency(values.comissaoAgendamentosPercentual)}
                onChange={(e) =>
                  update({
                    comissaoAgendamentosPercentual: parseCurrency(formatCurrencyInput(e.target.value)),
                  })
                }
                rightIcon={<Percent className="h-3.5 w-3.5" />}
              />
              <Input
                label={t('proff.commissionProducts')}
                type="text"
                inputMode="numeric"
                value={numberToCurrency(values.comissaoProdutosPercentual)}
                onChange={(e) =>
                  update({
                    comissaoProdutosPercentual: parseCurrency(formatCurrencyInput(e.target.value)),
                  })
                }
                rightIcon={<Percent className="h-3.5 w-3.5" />}
              />
            </div>
          </div>
        </Card>

      </div>
    </div>
  );
}
