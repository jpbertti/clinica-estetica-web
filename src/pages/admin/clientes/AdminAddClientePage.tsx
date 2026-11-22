import { useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Camera,
  Copy,
  Key,
  Mail,
  Phone,
  RotateCcw,
  Save,
  User as UserIcon,
} from 'lucide-react';
import { clientsRepo, generateTempPassword } from '@/repositories/clients';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { phoneMask } from '@/utils/format';
import { useT } from '@/i18n';

export default function AdminAddClientePage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((st) => st.clinicaAtivaId);
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const fileRef = useRef<HTMLInputElement>(null);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [password, setPassword] = useState(() => generateTempPassword());
  const [saving, setSaving] = useState(false);
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [errors, setErrors] = useState<{ nome?: string; email?: string; telefone?: string }>({});

  const onAvatarPick = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('cliadd.invalidImage'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('cliadd.imageTooBig'));
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const isValidEmail = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);
  const isValidPhone = useMemo(
    () => telefone.replace(/\D/g, '').length >= 10,
    [telefone]
  );
  const isValidNome = nome.trim().length >= 3;

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(
        `E-mail: ${email}\nSenha temporária: ${password}`
      );
      toast.success(t('cliadd.copied'));
    } catch {
      toast.error(t('cliadd.copyFail'));
    }
  };

  const handleSave = async () => {
    const newErrors: { nome?: string; email?: string; telefone?: string } = {};
    if (!isValidNome) newErrors.nome = nome.trim() ? t('cliadd.nameShort') : t('common.requiredField');
    if (!isValidEmail) newErrors.email = email.trim() ? t('common.invalidEmail') : t('common.requiredField');
    if (!isValidPhone)
      newErrors.telefone = telefone.trim() ? t('common.invalidPhone') : t('common.requiredField');
    if (newErrors.nome || newErrors.email || newErrors.telefone) {
      setErrors(newErrors);
      return;
    }
    if (saving || !clinicaAtivaId) return;
    setSaving(true);
    try {
      await clientsRepo.createWithAuth({
        clinicaId: clinicaAtivaId,
        nomeCompleto: nome.trim(),
        email: email.trim(),
        telefone: telefone.trim(),
        password,
        avatarFile,
        observacoes: observacoes.trim(),
      });
      setCredentialsOpen(true);
    } catch (e: any) {
      toast.error(e?.message ?? t('cliadd.createError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('cliadd.title')}
        subtitle={t('cliadd.subtitle')}
      />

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
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90"
              title={t('cliadd.choosePhoto')}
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
          <p className="mt-4 text-center text-xs text-ink-muted">
            {t('cliadd.photoHint')}
          </p>
        </Card>

          <Card className="flex flex-1 flex-col">
            <h3 className="mb-3 font-display text-lg text-primary">{t('common.observacoes')}</h3>
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="input-field flex-1 resize-none"
              placeholder={t('cliadd.obsPlaceholder')}
            />
          </Card>
        </div>

        <div className="space-y-4 md:col-span-2">
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('cliadd.personalData')}</h3>
            <div className="space-y-3">
              <Input
                label={t('prof.perfil.fullName')}
                value={nome}
                error={errors.nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  if (errors.nome) setErrors((p) => ({ ...p, nome: undefined }));
                }}
                placeholder={t('cliadd.namePlaceholder')}
                leftIcon={<UserIcon className="h-4 w-4" />}
              />
              <Input
                label={t('prof.perfil.email')}
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
                }}
                placeholder="email@exemplo.com"
                leftIcon={<Mail className="h-4 w-4" />}
                error={errors.email ?? (email && !isValidEmail ? t('common.invalidEmail') : undefined)}
              />
              <Input
                label={t('prof.perfil.phone')}
                value={telefone}
                onChange={(e) => {
                  setTelefone(phoneMask(e.target.value));
                  if (errors.telefone) setErrors((p) => ({ ...p, telefone: undefined }));
                }}
                placeholder="(00) 00000-0000"
                leftIcon={<Phone className="h-4 w-4" />}
                error={errors.telefone ?? (telefone && !isValidPhone ? t('common.invalidPhone') : undefined)}
              />
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('cliadd.accessPassword')}</h3>
            <div className="flex items-center gap-2">
              <Input
                value={password}
                readOnly
                leftIcon={<Key className="h-4 w-4" />}
                hint={t('cliadd.passwordHint')}
                className="font-mono"
              />
              <button
                onClick={() => setPassword(generateTempPassword())}
                title={t('cliadd.newPassword')}
                aria-label={t('cliadd.newPassword')}
                className="flex items-center justify-center rounded-lg border border-divider bg-white px-3 py-3 text-primary hover:bg-bg"
                type="button"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </Card>

        </div>

        {/* Rodapé full width */}
        <div className="flex justify-end gap-3 md:col-span-3">
          <Button
            variant="text"
            onClick={() => navigate(`${base}/clientes`)}
            disabled={saving}
            className="text-accent hover:bg-accent/10"
          >
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {t('cliadd.submit')}
          </Button>
        </div>
      </div>

      <Modal
        open={credentialsOpen}
        onClose={() => {
          setCredentialsOpen(false);
          navigate(`${base}/clientes`);
        }}
        title={t('cliadd.registered')}
        icon={<Key className="h-6 w-6" />}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={copyAll} leftIcon={<Copy className="h-4 w-4" />}>
              {t('cliadd.copyCreds')}
            </Button>
            <Button
              onClick={() => {
                setCredentialsOpen(false);
                navigate(`${base}/clientes`);
              }}
            >
              {t('common.concluir')}
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-ink-muted">
          {t('cliadd.keepCreds')}
        </p>
        <div className="space-y-2 rounded-lg bg-bg p-3 font-mono text-sm">
          <p>
            <span className="text-ink-muted">{t('prof.perfil.email')}:</span> <strong>{email}</strong>
          </p>
          <p>
            <span className="text-ink-muted">{t('common.senha')}:</span> <strong>{password}</strong>
          </p>
        </div>
      </Modal>
    </div>
  );
}
