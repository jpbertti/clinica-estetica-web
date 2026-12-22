import { Avatar } from '@/components/common/Avatar';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Camera,
  ClipboardList,
  Clock,
  FileSignature,
  HeartPulse,
  KeyRound,
  Loader2,
  LogOut,
  Lock,
  ShieldCheck,
  Utensils,
  HandCoins,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { mascaraTelefone } from '@/utils/format';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

type Field = 'nome' | 'cargo' | 'email' | 'telefone';

interface EditState {
  field: Field;
  label: string;
  value: string;
}

export default function ProfissionalPerfilPage() {
  const navigate = useNavigate();
  const sairDaConta = useSairDaConta('equipe');
  const t = useT();
  const { userNome, userEmail, userTelefone, userCargo, userAvatarUrl, updateProfile, uploadAvatar, removerAvatar } =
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
      toast.success(t('profissional.perfil.photoUpdated'));
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.perfil.photoError')));
    } finally {
      setUploading(false);
    }
  };

  const tirarFoto = async () => {
    setUploading(true);
    try {
      await removerAvatar();
      toast.success(t('formulario.photoRemoved'));
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.perfil.photoError')));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openEdit = (field: Field, label: string, value: string | null | undefined) => {
    setEdit({ field, label, value: value ?? '' });
  };

  const saveEdit = async () => {
    if (!edit) return;
    const raw = edit.value.trim();
    if (edit.field === 'email') {
      if (!emailValido(raw)) {
        toast.error(t('profissional.perfil.invalidEmail'));
        return;
      }
    }
    if (edit.field === 'telefone') {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 11 && digits.length !== 10) {
        toast.error(t('profissional.perfil.invalidPhone'));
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
      toast.success(t('profissional.perfil.updated'));
      setEdit(null);
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.perfil.updateError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('navegacao.perfil')} />

      {/* Foto, nome e cargo: soltos, sem cartão (molde do perfil da cliente) */}
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <div className="h-32 w-32 overflow-hidden rounded-full border-4 border-white shadow-elev">
            <Avatar src={userAvatarUrl} name={userNome} size={null} className="h-full w-full text-5xl" />
          </div>
          <button type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="absolute bottom-0 right-0 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-accent text-white shadow-card hover:opacity-90 disabled:opacity-50"
            aria-label={t('profissional.perfil.changePhoto')}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-5 w-5" />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onAvatarPick(e.target.files?.[0] ?? null)}
          />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold text-primary md:text-3xl">{userNome}</h2>
        <p className="mt-1 text-sm text-ink-muted">{userCargo ?? t('profissional.perfil.noRole')}</p>
        {userAvatarUrl && <RemoverFoto onClick={() => void tirarFoto()} disabled={uploading} className="mt-2" />}
      </div>

      <section className="mt-8">
        <p className="eyebrow">{t('appCliente.perfil.eyebrowData')}</p>
        <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('profissional.perfil.personalData')}</h2>
        <ul className="mt-4 divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
          <InfoItem
            label={t('profissional.perfil.fullName')}
            value={userNome ?? t('comum.naoInformado')}
            onEdit={() => openEdit('nome', t('profissional.perfil.editName'), userNome)}
            editLabel={t('comum.editar')}
          />
          <InfoItem
            label={t('profissional.perfil.role')}
            value={userCargo ?? t('comum.naoInformado')}
            onEdit={() => openEdit('cargo', t('profissional.perfil.role'), userCargo)}
            editLabel={t('comum.editar')}
          />
          <InfoItem
            label={t('profissional.perfil.email')}
            value={userEmail ?? t('comum.naoInformado')}
            onEdit={() => openEdit('email', t('profissional.perfil.email'), userEmail)}
            editLabel={t('comum.editar')}
          />
          <InfoItem
            label={t('profissional.perfil.phone')}
            value={userTelefone ? mascaraTelefone(userTelefone) : t('comum.naoInformado')}
            onEdit={() => openEdit('telefone', t('profissional.perfil.phone'), userTelefone)}
            editLabel={t('comum.editar')}
          />
        </ul>
      </section>

      <section className="mt-8 pb-8">
        <p className="eyebrow">{t('appCliente.perfil.eyebrowSettings')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('navegacao.configuracoes')}</h2>
        <div className="flex flex-col gap-6">
          <MenuList grupo={t('profissional.perfil.grpAgenda')}>
            <MenuItem
              icone={<Clock />}
              titulo={t('profissional.perfil.workHours')}
              descricao={t('profissional.perfil.workHoursDesc')}
              onClick={() => navigate('/profissional/gerenciar-agenda?tab=0')}
            />
            <MenuItem
              icone={<Utensils />}
              titulo={t('profissional.perfil.lunch')}
              descricao={t('profissional.perfil.lunchDesc')}
              onClick={() => navigate('/profissional/gerenciar-agenda?tab=1')}
            />
            <MenuItem
              icone={<Lock />}
              titulo={t('profissional.perfil.block')}
              descricao={t('profissional.perfil.blockDesc')}
              onClick={() => navigate('/profissional/gerenciar-agenda?tab=2')}
            />
          </MenuList>

          <MenuList grupo={t('profissional.perfil.grpModels')}>
            <MenuItem
              icone={<ClipboardList />}
              titulo={t('profissional.perfil.formTemplates')}
              descricao={t('profissional.perfil.formTemplatesDesc')}
              onClick={() => navigate('/profissional/modelos-ficha')}
            />
            <MenuItem
              icone={<FileSignature />}
              titulo={t('profissional.perfil.consentTemplates')}
              descricao={t('profissional.perfil.consentTemplatesDesc')}
              onClick={() => navigate('/profissional/modelos-termo')}
            />
            <MenuItem
              icone={<HeartPulse />}
              titulo={t('orientacoes.menuTitulo')}
              descricao={t('orientacoes.menuSubClinica')}
              onClick={() => navigate('/profissional/modelos-orientacao')}
            />
          </MenuList>

          <MenuList grupo={t('profissional.perfil.grpAccount')}>
            <MenuItem
              icone={<HandCoins />}
              titulo={t('financeiro.comMinhasTitulo')}
              descricao={t('financeiro.comMinhasMenu')}
              onClick={() => navigate('/profissional/comissoes')}
            />
            <MenuItem
              icone={<KeyRound />}
              titulo={t('profissional.perfil.changePassword')}
              descricao={t('profissional.perfil.changePasswordDesc')}
              onClick={() => navigate('/profissional/alterar-senha')}
            />
            <MenuItem
              icone={<ShieldCheck />}
              titulo={t('senha.doisFatores.title')}
              descricao={t('senha.doisFatores.menuDesc')}
              onClick={() => navigate('/profissional/verificacao-duas-etapas')}
            />
            <MenuItem
              perigo
              icone={<LogOut />}
              titulo={t('profissional.perfil.logout')}
              descricao={t('profissional.perfil.logoutDesc')}
              onClick={() => { void sairDaConta(); }}
            />
          </MenuList>
        </div>
      </section>

      <Modal
        open={!!edit}
        onClose={() => !saving && setEdit(null)}
        title={edit ? `${t('comum.editar')} ${edit.label}` : ''}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={() => setEdit(null)} disabled={saving}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={saveEdit} loading={saving}>
              {t('comum.salvar')}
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
                    ? mascaraTelefone(e.target.value)
                    : e.target.value,
              })
            }
            type={edit.field === 'email' ? 'email' : 'text'}
            inputMode={edit.field === 'telefone' ? 'tel' : 'text'}
            placeholder={`${t('profissional.perfil.newValuePrefix')} ${edit.label.toLowerCase()}`}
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
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="meta-label">{label}</p>
        <p className="mt-1 truncate text-sm text-ink">{value}</p>
      </div>
      <button type="button" onClick={onEdit} className="link-action shrink-0 text-sm">
        {editLabel}
      </button>
    </li>
  );
}
