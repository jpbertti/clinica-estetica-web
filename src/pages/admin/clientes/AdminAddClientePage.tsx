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
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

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
  // Cadastrada sem e-mail: não há o que copiar, a equipe põe o e-mail na ficha.
  const [salvouSemEmail, setSalvouSemEmail] = useState(false);
  const [errors, setErrors] = useState<{ nome?: string; email?: string; telefone?: string }>({});

  const onAvatarPick = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('clienteNovo.invalidImage'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('clienteNovo.imageTooBig'));
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  // E-mail é opcional: vazio passa, digitado precisa ser válido.
  const semEmail = !email.trim();
  const isValidEmail = useMemo(() => !email.trim() || emailValido(email), [email]);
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
      toast.success(t('clienteNovo.copied'));
    } catch {
      toast.error(t('clienteNovo.copyFail'));
    }
  };

  const handleSave = async () => {
    const newErrors: { nome?: string; email?: string; telefone?: string } = {};
    if (!isValidNome) newErrors.nome = nome.trim() ? t('clienteNovo.nameShort') : t('comum.requiredField');
    if (!isValidEmail) newErrors.email = t('comum.invalidEmail');
    if (!isValidPhone)
      newErrors.telefone = telefone.trim() ? t('comum.invalidPhone') : t('comum.requiredField');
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
      setSalvouSemEmail(semEmail);
      setCredentialsOpen(true);
    } catch (e) {
      toast.error(humanizeError(e, t('clienteNovo.createError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate(`${base}/clientes`)} title={t('clienteNovo.title')} />

      <div className="flex flex-col gap-8">
        {/* Foto: opcional, numa linha */}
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
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
            >
              {avatarPreview ? t('formulario.changePhoto') : t('clienteNovo.choosePhoto')}
            </button>
            <p className="text-sm text-ink-muted">{t('formulario.optional')}</p>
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
          <p className="eyebrow">{t('clienteNovo.dataEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('clienteNovo.personalData')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('profissional.perfil.fullName')}
              value={nome}
              error={errors.nome}
              autoComplete="name"
              onChange={(e) => {
                setNome(e.target.value);
                if (errors.nome) setErrors((p) => ({ ...p, nome: undefined }));
              }}
              placeholder={t('clienteNovo.namePlaceholder')}
              leftIcon={<UserIcon className="h-4 w-4" />}
            />
            <Input
              label={t('profissional.perfil.phone')}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={telefone}
              onChange={(e) => {
                setTelefone(mascaraTelefone(e.target.value));
                if (errors.telefone) setErrors((p) => ({ ...p, telefone: undefined }));
              }}
              placeholder="(11) 98765-4321"
              leftIcon={<Phone className="h-4 w-4" />}
              error={errors.telefone ?? (telefone && !isValidPhone ? t('comum.invalidPhone') : undefined)}
            />
            <Input
              label={t('profissional.perfil.email')}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="email@exemplo.com"
              hint={t('clienteNovo.emailOptional')}
              leftIcon={<Mail className="h-4 w-4" />}
              error={errors.email ?? (email && !isValidEmail ? t('comum.invalidEmail') : undefined)}
            />
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('clienteNovo.accessEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('clienteNovo.accessPassword')}</h2>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  value={password}
                  readOnly
                  aria-label={t('clienteNovo.accessPassword')}
                  leftIcon={<Key className="h-4 w-4" />}
                  hint={semEmail ? t('clienteNovo.noEmailHint') : t('clienteNovo.passwordHint')}
                  className="num"
                />
              </div>
              <button
                onClick={() => setPassword(generateTempPassword())}
                title={t('clienteNovo.newPassword')}
                aria-label={t('clienteNovo.newPassword')}
                className="icon-btn mt-1"
                type="button"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('clienteNovo.notesEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('comum.observacoes')}</h2>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={3}
              aria-label={t('comum.observacoes')}
              className="input-field resize-none"
              placeholder={t('clienteNovo.obsPlaceholder')}
            />
          </div>
        </section>

        {/* Ações: principal com largura total no celular */}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="cancel" onClick={() => navigate(`${base}/clientes`)} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />} className="w-full sm:w-auto">
            {t('clienteNovo.submit')}
          </Button>
        </div>
      </div>

      <Modal
        open={credentialsOpen}
        onClose={() => {
          setCredentialsOpen(false);
          navigate(`${base}/clientes`);
        }}
        title={t('clienteNovo.registered')}
        icon={<Key className="h-6 w-6" />}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            {!salvouSemEmail && (
              <Button variant="outline" onClick={copyAll} leftIcon={<Copy className="h-4 w-4" />}>
                {t('clienteNovo.copyCreds')}
              </Button>
            )}
            <Button
              onClick={() => {
                setCredentialsOpen(false);
                navigate(`${base}/clientes`);
              }}
            >
              {t('comum.concluir')}
            </Button>
          </div>
        }
      >
        {salvouSemEmail ? (
          <p className="text-sm text-ink-muted">{t('clienteNovo.noEmailDone')}</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-muted">
              {t('clienteNovo.keepCreds')}
            </p>
            <div className="space-y-2 rounded-lg bg-bg p-3 font-mono text-sm">
              <p>
                <span className="text-ink-muted">{t('profissional.perfil.email')}:</span> <strong>{email}</strong>
              </p>
              <p>
                <span className="text-ink-muted">{t('comum.senha')}:</span> <strong>{password}</strong>
              </p>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
