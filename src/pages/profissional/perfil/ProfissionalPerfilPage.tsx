import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Camera,
  ChevronRight,
  ClipboardList,
  Clock,
  FileSignature,
  KeyRound,
  Loader2,
  LogOut,
  Lock,
  Pencil,
  User,
  Utensils,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { phoneMask } from '@/utils/format';
import { useT } from '@/i18n';

type Field = 'nome' | 'cargo' | 'email' | 'telefone';

interface EditState {
  field: Field;
  label: string;
  value: string;
}

export default function ProfissionalPerfilPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userNome, userEmail, userTelefone, userCargo, userAvatarUrl, updateProfile, uploadAvatar } =
    useAuth();

  const [uploading, setUploading] = useState(false);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const onAvatarPick = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      await uploadAvatar(file);
      toast.success(t('prof.perfil.photoUpdated'));
    } catch (e: any) {
      toast.error(e?.message ?? t('prof.perfil.photoError'));
    } finally {
      setUploading(false);
    }
  };

  const openEdit = (field: Field, label: string, value: string | null | undefined) => {
    setEdit({ field, label, value: value ?? '' });
  };

  const saveEdit = async () => {
    if (!edit) return;
    const raw = edit.value.trim();
    if (edit.field === 'email') {
      if (!raw.includes('@') || !raw.includes('.')) {
        toast.error(t('prof.perfil.invalidEmail'));
        return;
      }
    }
    if (edit.field === 'telefone') {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 11 && digits.length !== 10) {
        toast.error(t('prof.perfil.invalidPhone'));
        return;
      }
    }
    setSaving(true);
    try {
      const updates: Parameters<typeof updateProfile>[0] = {};
      if (edit.field === 'nome') updates.nome = raw;
      if (edit.field === 'cargo') updates.cargo = raw;
      if (edit.field === 'email') updates.email = raw;
      if (edit.field === 'telefone') updates.telefone = raw;
      await updateProfile(updates);
      toast.success(t('prof.perfil.updated'));
      setEdit(null);
    } catch (e: any) {
      toast.error(e?.message ?? t('prof.perfil.updateError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Coluna 1: avatar + nome */}
      <Card className="flex flex-col items-center text-center lg:col-span-1">
        <div className="relative">
          <div className="h-32 w-32 overflow-hidden rounded-full border-4 border-white shadow-elev">
            <img
              src={
                userAvatarUrl ??
                'https://cdn-icons-png.flaticon.com/512/149/149071.png'
              }
              alt={userNome ?? 'Avatar'}
              className="h-full w-full object-cover"
            />
          </div>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90 disabled:opacity-50"
            title={t('prof.perfil.changePhoto')}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onAvatarPick(e.target.files?.[0] ?? null)}
          />
        </div>
        <h2 className="mt-5 font-display text-3xl font-bold text-primary">{userNome}</h2>
        <p className="mt-1 text-xs font-bold uppercase tracking-widest text-accent">
          {userCargo ?? t('prof.perfil.noRole')}
        </p>
      </Card>

      {/* Coluna 2: dados pessoais + ações */}
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <div className="mb-4 flex items-center gap-3">
            <span className="rounded-md bg-soft-green p-2 text-primary">
              <User className="h-4 w-4" />
            </span>
            <h3 className="font-display text-xl font-bold text-primary">{t('prof.perfil.personalData')}</h3>
          </div>

          <ul className="divide-y divide-divider">
            <InfoItem
              label={t('prof.perfil.fullName')}
              value={userNome ?? t('common.naoInformado')}
              onEdit={() => openEdit('nome', t('prof.perfil.editName'), userNome)}
              editLabel={t('common.editar')}
            />
            <InfoItem
              label={t('prof.perfil.role')}
              value={userCargo ?? t('common.naoInformado')}
              onEdit={() => openEdit('cargo', t('prof.perfil.role'), userCargo)}
              editLabel={t('common.editar')}
            />
            <InfoItem
              label={t('prof.perfil.email')}
              value={userEmail ?? t('common.naoInformado')}
              onEdit={() => openEdit('email', t('prof.perfil.email'), userEmail)}
              editLabel={t('common.editar')}
            />
            <InfoItem
              label={t('prof.perfil.phone')}
              value={userTelefone ?? t('common.naoInformado')}
              onEdit={() => openEdit('telefone', t('prof.perfil.phone'), userTelefone)}
              editLabel={t('common.editar')}
            />
          </ul>
        </Card>

        <div className="grid gap-3 md:grid-cols-2">
          <ActionCard
            icon={<Clock className="h-5 w-5" />}
            title={t('prof.perfil.workHours')}
            subtitle={t('prof.perfil.workHoursDesc')}
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=0')}
          />
          <ActionCard
            icon={<Utensils className="h-5 w-5" />}
            title={t('prof.perfil.lunch')}
            subtitle={t('prof.perfil.lunchDesc')}
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=1')}
          />
          <ActionCard
            icon={<Lock className="h-5 w-5" />}
            title={t('prof.perfil.block')}
            subtitle={t('prof.perfil.blockDesc')}
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=2')}
          />
          <ActionCard
            icon={<ClipboardList className="h-5 w-5" />}
            title={t('prof.perfil.formTemplates')}
            subtitle={t('prof.perfil.formTemplatesDesc')}
            onClick={() => navigate('/profissional/modelos-ficha')}
          />
          <ActionCard
            icon={<FileSignature className="h-5 w-5" />}
            title={t('prof.perfil.consentTemplates')}
            subtitle={t('prof.perfil.consentTemplatesDesc')}
            onClick={() => navigate('/profissional/modelos-termo')}
          />
          <ActionCard
            icon={<KeyRound className="h-5 w-5" />}
            title={t('prof.perfil.changePassword')}
            subtitle={t('prof.perfil.changePasswordDesc')}
            onClick={() => navigate('/profissional/alterar-senha')}
          />
        </div>

        <button
          onClick={() => navigate('/profissional/confirmacao-logout')}
          className="flex w-full items-center gap-3 rounded-2xl border border-status-error bg-white p-4 text-left shadow-card hover:bg-status-error-light/40"
        >
          <span className="rounded-md bg-status-error-light p-2 text-status-error">
            <LogOut className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="font-display text-lg font-bold text-status-error">{t('prof.perfil.logout')}</p>
            <p className="text-xs text-ink-muted">{t('prof.perfil.logoutDesc')}</p>
          </div>
          <ChevronRight className="h-4 w-4 text-status-error" />
        </button>
      </div>

      <Modal
        open={!!edit}
        onClose={() => !saving && setEdit(null)}
        title={edit ? `${t('common.editar')} ${edit.label}` : ''}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setEdit(null)} disabled={saving}>
              {t('common.cancelar')}
            </Button>
            <Button onClick={saveEdit} loading={saving}>
              {t('common.salvar')}
            </Button>
          </div>
        }
      >
        {edit && (
          <Input
            label={edit.label}
            value={edit.value}
            onChange={(e) =>
              setEdit({
                ...edit,
                value:
                  edit.field === 'telefone'
                    ? phoneMask(e.target.value)
                    : e.target.value,
              })
            }
            type={edit.field === 'email' ? 'email' : 'text'}
            inputMode={edit.field === 'telefone' ? 'tel' : 'text'}
            placeholder={`${t('prof.perfil.newValuePrefix')} ${edit.label.toLowerCase()}`}
            autoFocus
          />
        )}
      </Modal>
    </div>
  );
}

function InfoItem({
  label,
  value,
  onEdit,
  editLabel,
}: {
  label: string;
  value: string;
  onEdit: () => void;
  editLabel: string;
}) {
  return (
    <li className="flex items-center justify-between py-3">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{label}</p>
        <p className="mt-1 truncate text-sm text-ink">{value}</p>
      </div>
      <button
        onClick={onEdit}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-accent hover:bg-bg"
      >
        <Pencil className="h-3 w-3" /> {editLabel}
      </button>
    </li>
  );
}

function ActionCard({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg"
    >
      <span className="rounded-md bg-primary/10 p-2 text-primary">{icon}</span>
      <div className="flex-1">
        <p className="font-display text-base font-bold text-primary">{title}</p>
        <p className="text-xs text-ink-muted">{subtitle}</p>
      </div>
      <ChevronRight className="h-4 w-4 text-accent" />
    </button>
  );
}
