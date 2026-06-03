import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Badge as BadgeIcon,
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
  Utensils,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { phoneMask } from '@/utils/format';

type Field = 'nome' | 'cargo' | 'email' | 'telefone';

interface EditState {
  field: Field;
  label: string;
  value: string;
}

export default function ProfissionalPerfilPage() {
  const navigate = useNavigate();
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
      toast.success('Foto de perfil atualizada!');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar imagem.');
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
        toast.error('E-mail inválido.');
        return;
      }
    }
    if (edit.field === 'telefone') {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 11 && digits.length !== 10) {
        toast.error('Telefone inválido.');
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
      toast.success('Perfil atualizado!');
      setEdit(null);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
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
            title="Trocar foto"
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
          {userCargo ?? 'Cargo não informado'}
        </p>
      </Card>

      {/* Coluna 2: dados pessoais + ações */}
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <div className="mb-4 flex items-center gap-3">
            <span className="rounded-md bg-soft-green p-2 text-primary">
              <BadgeIcon className="h-4 w-4" />
            </span>
            <h3 className="font-display text-xl font-bold text-primary">Dados Pessoais</h3>
          </div>

          <ul className="divide-y divide-divider">
            <InfoItem
              label="Nome completo"
              value={userNome ?? 'Não informado'}
              onEdit={() => openEdit('nome', 'Nome', userNome)}
            />
            <InfoItem
              label="Cargo"
              value={userCargo ?? 'Não informado'}
              onEdit={() => openEdit('cargo', 'Cargo', userCargo)}
            />
            <InfoItem
              label="E-mail"
              value={userEmail ?? 'Não informado'}
              onEdit={() => openEdit('email', 'E-mail', userEmail)}
            />
            <InfoItem
              label="Telefone"
              value={userTelefone ?? 'Não informado'}
              onEdit={() => openEdit('telefone', 'Telefone', userTelefone)}
            />
          </ul>
        </Card>

        <div className="grid gap-3 md:grid-cols-2">
          <ActionCard
            icon={<Clock className="h-5 w-5" />}
            title="Horário de Trabalho"
            subtitle="Defina seus horários de trabalho"
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=0')}
          />
          <ActionCard
            icon={<Utensils className="h-5 w-5" />}
            title="Horário de Almoço"
            subtitle="Defina seu intervalo diário"
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=1')}
          />
          <ActionCard
            icon={<Lock className="h-5 w-5" />}
            title="Bloqueio de Agenda"
            subtitle="Bloquear horários específicos"
            onClick={() => navigate('/profissional/gerenciar-agenda?tab=2')}
          />
          <ActionCard
            icon={<ClipboardList className="h-5 w-5" />}
            title="Modelos de Ficha"
            subtitle="Crie e gerencie suas fichas de avaliação"
            onClick={() => navigate('/profissional/modelos-ficha')}
          />
          <ActionCard
            icon={<FileSignature className="h-5 w-5" />}
            title="Modelos de Termo"
            subtitle="Crie e gerencie seus termos de consentimento"
            onClick={() => navigate('/profissional/modelos-termo')}
          />
          <ActionCard
            icon={<KeyRound className="h-5 w-5" />}
            title="Alterar Senha"
            subtitle="Mantenha sua conta segura"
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
            <p className="font-display text-lg font-bold text-status-error">Sair da conta</p>
            <p className="text-xs text-ink-muted">Encerrar sessão no aplicativo</p>
          </div>
          <ChevronRight className="h-4 w-4 text-status-error" />
        </button>
      </div>

      <Modal
        open={!!edit}
        onClose={() => !saving && setEdit(null)}
        title={edit ? `Editar ${edit.label}` : ''}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setEdit(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={saveEdit} loading={saving}>
              Salvar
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
            placeholder={`Digite o novo ${edit.label.toLowerCase()}`}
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
}: {
  label: string;
  value: string;
  onEdit: () => void;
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
        <Pencil className="h-3 w-3" /> Editar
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
