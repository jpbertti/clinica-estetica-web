import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  Camera,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Coins,
  Download,
  FileSignature,
  HelpCircle,
  Images,
  LogOut,
  Lock,
  Megaphone,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { phoneMask } from '@/utils/format';
import { baixarMeusDados, excluirMeusDados } from '@/features/lgpd/consent';
import { BackButton } from '@/components/common/BackButton';
import { ClienteTopBar } from '@/components/common/ClienteTopBar';
import { useT, useI18n } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';
const COLOR_SOFT_GREEN = '#6E8F7B';

type EditField = 'nome' | 'email' | 'telefone';

export default function PerfilPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const {
    userNome,
    userEmail,
    userTelefone,
    userAvatarUrl,
    userCriadoEm,
    uploadAvatar,
    updateProfile,
    isAdmin,
    isProfissional,
    logout,
  } = useAuth();
  const isAdminVal = isAdmin();
  const isProfVal = isProfissional();
  const { canInstall, promptInstall } = usePwaInstall();
  const push = usePushNotifications();

  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const PALAVRA_CONFIRMACAO = t('cli.perfil.confirmWord');
  const podeExcluir = confirmText.trim() === PALAVRA_CONFIRMACAO;

  const abrirExclusao = () => {
    setConfirmText('');
    setConfirmDelete(true);
  };
  const fecharExclusao = () => {
    setConfirmDelete(false);
    setConfirmText('');
  };

  const fileRef = useRef<HTMLInputElement>(null);

  const handleBaixarDados = async () => {
    setUpdating(true);
    try {
      await baixarMeusDados();
      showToast(t('cli.perfil.dataDownloaded'));
    } catch (e: any) {
      showToast(e?.message ?? t('cli.perfil.exportError'), false);
    } finally {
      setUpdating(false);
    }
  };

  const handleExcluirConta = async () => {
    if (!podeExcluir) return;
    setDeleting(true);
    try {
      await excluirMeusDados();
      await logout();
      navigate('/login', { replace: true });
    } catch (e: any) {
      setDeleting(false);
      fecharExclusao();
      showToast(e?.message ?? t('cli.perfil.deleteError'), false);
    }
  };

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    window.setTimeout(() => setToast(null), 3000);
  };

  const formatDate = (iso: string | null) => {
    const fmt = (d: Date) =>
      `${t('cli.perfil.clientSincePrefix')}${new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(d)}`;
    if (!iso) return fmt(new Date('2024-03-14T00:00:00'));
    try {
      return fmt(new Date(iso));
    } catch {
      return fmt(new Date('2024-03-14T00:00:00'));
    }
  };

  const onAvatarClick = () => fileRef.current?.click();

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUpdating(true);
    try {
      await uploadAvatar(file);
      showToast(t('cli.perfil.avatarUpdated'));
    } catch (err: any) {
      showToast(t('cli.perfil.avatarError') + (err?.message ?? ''), false);
    } finally {
      setUpdating(false);
    }
  };

  const openEdit = (field: EditField) => {
    setEditError(null);
    if (field === 'nome') setEditValue(userNome ?? '');
    else if (field === 'email') setEditValue(userEmail ?? '');
    else setEditValue(userTelefone ? phoneMask(userTelefone) : '');
    setEditing(field);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const value = editValue.trim();
    setEditError(null);

    if (editing === 'email') {
      if (!value.includes('@') || !value.includes('.')) {
        setEditError(t('cli.perfil.invalidEmail'));
        return;
      }
    } else if (editing === 'telefone') {
      const digits = value.replace(/\D/g, '');
      if (digits.length < 10) {
        setEditError(t('cli.perfil.invalidPhone'));
        return;
      }
    } else if (editing === 'nome') {
      if (value.length < 2) {
        setEditError(t('cli.perfil.invalidName'));
        return;
      }
    }

    setUpdating(true);
    try {
      if (editing === 'nome') {
        await updateProfile({ nome: value });
      } else if (editing === 'email') {
        await updateProfile({ email: value });
      } else if (editing === 'telefone') {
        await updateProfile({ telefone: value.replace(/\D/g, '') });
      }
      showToast(t('cli.perfil.updated'));
      setEditing(null);
    } catch (err: any) {
      setEditError(err?.message ?? t('cli.perfil.updateError'));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl pb-14">
        {/* Cabeçalho do cliente (igual ao da home/agenda logada) */}
        <ClienteTopBar className="px-6 pt-6" />

        <header className="mt-6 px-6">
          <div className="relative flex items-center">
            <BackButton onClick={() => navigate('/inicio')} />
            <h1
              className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.perfil.title')}
            </h1>
          </div>
          <div
            className="mt-4 border-t"
            style={{ borderColor: `${COLOR_ACCENT}33` }}
          />
        </header>

        {/* Foto + "cliente desde" à esquerda; Informações Pessoais à direita */}
        <div className="grid grid-cols-1 gap-8 px-6 py-6 md:grid-cols-[420px,1fr] md:items-start">
          {/* Esquerda: foto, nome e desde quando é cliente */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <div
                className="overflow-hidden rounded-full bg-white"
                style={{
                  width: 140,
                  height: 140,
                  border: '4px solid #FFFFFF',
                  boxShadow: '0 8px 15px rgba(0,0,0,0.1)',
                }}
              >
                <img
                  src={
                    userAvatarUrl ??
                    `https://ui-avatars.com/api/?name=${encodeURIComponent(userNome ?? t('common.cliente'))}&background=2F5E46&color=fff&size=512`
                  }
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
              <button
                onClick={onAvatarClick}
                disabled={updating}
                className="absolute bottom-0 right-0 flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-60"
                style={{
                  backgroundColor: COLOR_ACCENT,
                  border: '3px solid #FFFFFF',
                  boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
                }}
                aria-label={t('cli.perfil.changePhoto')}
              >
                <Camera className="h-5 w-5 text-white" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={onFileChange}
              />
            </div>

            <h2
              className="mt-6 font-display text-2xl font-bold md:text-[28px]"
              style={{ color: COLOR_PRIMARY }}
            >
              {userNome ?? t('cli.perfil.user')}
            </h2>
            <p
              className="mt-2 text-sm italic"
              style={{ color: `${COLOR_SOFT_GREEN}B3` }}
            >
              {formatDate(userCriadoEm)}
            </p>
          </div>

          {/* Direita: título FORA do card (com ícone) + card com os dados */}
          <div>
            <div className="flex items-center gap-3">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-[10px]"
                style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
              >
                <UserIcon className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
              </div>
              <h3
                className="font-display text-xl font-bold md:text-2xl"
                style={{ color: COLOR_PRIMARY }}
              >
                {t('cli.perfil.personalInfo')}
              </h3>
            </div>

            <div
              className="mt-4 rounded-[20px] bg-white p-5"
              style={{
                border: `1px solid ${COLOR_ACCENT}1A`,
                boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
              }}
            >
              <div className="grid grid-cols-1 gap-5 pl-1">
                <InfoRow
                  label={t('cli.perfil.fullName')}
                  value={userNome ?? t('cli.prod.notInformed')}
                  onEdit={() => openEdit('nome')}
                />
                <InfoRow
                  label={t('pwd.emailLabel')}
                  value={userEmail ?? t('cli.prod.notInformed')}
                  onEdit={() => openEdit('email')}
                />
                <InfoRow
                  label={t('cli.perfil.phoneLabel')}
                  value={userTelefone ? phoneMask(userTelefone) : t('cli.prod.notInformed')}
                  onEdit={() => openEdit('telefone')}
                />
              </div>
            </div>
          </div>
        </div>

        <section className="mt-8 px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-[10px]"
              style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
            >
              <Settings className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
            </div>
            <h3
              className="font-display text-xl font-bold md:text-2xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('nav.configuracoes')}
            </h3>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <ActionItem
              icon={<ShoppingBag className="h-5 w-5" />}
              title={t('cli.prod.title')}
              subtitle={t('cli.perfil.subProducts')}
              onClick={() => navigate('/meus-produtos')}
            />
            <ActionItem
              icon={<Package className="h-5 w-5" />}
              title={t('cli.pkg.title')}
              subtitle={t('cli.perfil.subPackages')}
              onClick={() => navigate('/meus-pacotes')}
            />
            <ActionItem
              icon={<Coins className="h-5 w-5" />}
              title={t('cli.fid.title')}
              subtitle={t('cli.fid.subtitle')}
              onClick={() => navigate('/fidelidade')}
            />
            <ActionItem
              icon={<ClipboardList className="h-5 w-5" />}
              title={t('cli.fichas.title')}
              subtitle={t('cli.perfil.subForms')}
              onClick={() => navigate('/minhas-fichas')}
            />
            <ActionItem
              icon={<FileSignature className="h-5 w-5" />}
              title={t('cli.termos.title')}
              subtitle={t('cli.perfil.subTerms')}
              onClick={() => navigate('/meus-termos')}
            />
            <ActionItem
              icon={<Images className="h-5 w-5" />}
              title={t('cli.fotos.title')}
              subtitle={t('cli.perfil.subPhotos')}
              onClick={() => navigate('/minhas-fotos')}
            />
            {canInstall && (
              <ActionItem
                icon={<Download className="h-5 w-5" />}
                title={t('cli.perfil.installTitle')}
                subtitle={t('cli.perfil.installSub')}
                onClick={promptInstall}
              />
            )}
            {push.available && (
              <ActionItem
                icon={
                  push.enabled ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />
                }
                title={push.enabled ? t('cli.perfil.pushOff') : t('cli.perfil.pushOn')}
                subtitle={
                  push.busy
                    ? t('cli.perfil.processing')
                    : push.enabled
                      ? t('cli.perfil.pushOnSub')
                      : t('cli.perfil.pushOffSub')
                }
                onClick={push.toggle}
              />
            )}
            {isProfVal && (
              <ActionItem
                icon={<CalendarClock className="h-5 w-5" />}
                title={t('cli.perfil.manageAgenda')}
                subtitle={t('cli.perfil.manageAgendaSub')}
                onClick={() => navigate('/profissional/gerenciar-agenda')}
              />
            )}
            {isAdminVal && (
              <>
                <ActionItem
                  icon={<Megaphone className="h-5 w-5" />}
                  title={t('cli.perfil.promoManager')}
                  subtitle={t('cli.perfil.promoManagerSub')}
                  onClick={() => navigate('/admin/promocoes')}
                />
                <ActionItem
                  icon={<ShieldCheck className="h-5 w-5" />}
                  title={t('cli.perfil.backPanel')}
                  subtitle={t('cli.perfil.backPanelSub')}
                  onClick={() => navigate('/admin')}
                />
              </>
            )}
            <ActionItem
              icon={<Lock className="h-5 w-5" />}
              title={t('pwd.changeTitle')}
              subtitle={t('cli.perfil.changePwdSub')}
              onClick={() => navigate('/alterar-senha')}
            />
            <ActionItem
              icon={<Star className="h-5 w-5" />}
              title={t('cli.perfil.reviewHistory')}
              subtitle={t('cli.perfil.reviewHistorySub')}
              onClick={() => navigate('/historico-avaliacoes')}
            />
            <ActionItem
              icon={<HelpCircle className="h-5 w-5" />}
              title={t('cli.help.title')}
              subtitle={t('cli.perfil.helpSub')}
              onClick={() => navigate('/ajuda-suporte')}
            />
            <ActionItem
              icon={<Download className="h-5 w-5" />}
              title={t('cli.perfil.downloadData')}
              subtitle={t('cli.perfil.downloadDataSub')}
              onClick={handleBaixarDados}
            />
            <ActionItem
              icon={<Trash2 className="h-5 w-5" />}
              title={t('cli.perfil.deleteAccount')}
              subtitle={t('cli.perfil.deleteAccountSub')}
              onClick={abrirExclusao}
            />
            <ActionItem
              icon={<LogOut className="h-5 w-5" />}
              title={t('clogout.confirm')}
              subtitle={t('cli.perfil.logoutSub')}
              onClick={() => navigate('/confirmacao-logout')}
            />
          </div>
        </section>
      </div>

      {updating && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30">
          <div
            className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
            style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }}
          />
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-elev">
            <div className="mb-3 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-status-error-light text-status-error">
                <Trash2 className="h-5 w-5" />
              </span>
              <h3 className="font-display text-lg font-bold text-primary">{t('cli.perfil.deleteAccount')}</h3>
            </div>
            <p className="text-sm text-ink">
              {t('cli.perfil.deleteBody1A')}<strong>{t('cli.perfil.deleteBodyStrong')}</strong>{t('cli.perfil.deleteBody1B')}
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              {t('cli.perfil.deleteBody2')}
            </p>

            <label className="mt-4 block">
              <span className="text-sm text-ink">
                {t('cli.perfil.confirmTypeA')}<strong>{PALAVRA_CONFIRMACAO}</strong>{t('cli.perfil.confirmTypeB')}
              </span>
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                disabled={deleting}
                placeholder={PALAVRA_CONFIRMACAO}
                autoFocus
                autoComplete="off"
                aria-label={`${t('cli.perfil.typeAriaA')}${PALAVRA_CONFIRMACAO}${t('cli.perfil.typeAriaB')}`}
                className="input-field mt-1.5"
                onKeyDown={(e) => { if (e.key === 'Enter' && podeExcluir) handleExcluirConta(); }}
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={fecharExclusao}
                disabled={deleting}
                className="rounded-lg px-4 py-2.5 text-sm font-bold text-accent transition hover:bg-accent/10 disabled:opacity-60"
              >
                {t('common.cancelar')}
              </button>
              <button
                onClick={handleExcluirConta}
                disabled={deleting || !podeExcluir}
                className="inline-flex items-center gap-2 rounded-lg bg-status-error px-4 py-2.5 text-sm font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deleting ? (
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                {t('cli.perfil.deletePermanently')}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-3 text-sm font-semibold text-white shadow-lg"
          style={{
            backgroundColor: toast.ok ? COLOR_PRIMARY : '#DC2626',
          }}
        >
          {toast.msg}
        </div>
      )}

      {editing && (
        <EditDialog
          field={editing}
          value={editValue}
          onChange={setEditValue}
          onCancel={() => setEditing(null)}
          onSave={saveEdit}
          error={editError}
          saving={updating}
        />
      )}
    </div>
  );
}

function InfoRow({
  label,
  value,
  onEdit,
}: {
  label: string;
  value: string;
  onEdit: () => void;
}) {
  const t = useT();
  return (
    <div className="flex items-end gap-3">
      <div className="flex-1 min-w-0">
        <p
          className="text-[11px] font-bold tracking-[1.2px]"
          style={{ color: COLOR_SOFT_GREEN }}
        >
          {label}
        </p>
        <p className="mt-1 truncate text-sm" style={{ color: '#2B2B2B' }}>
          {value}
        </p>
      </div>
      <button
        onClick={onEdit}
        className="text-xs font-bold uppercase"
        style={{ color: COLOR_ACCENT }}
      >
        {t('ana.edit')}
      </button>
    </div>
  );
}

function ActionItem({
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
      className="flex w-full items-center gap-4 rounded-[20px] bg-white p-5 text-left transition hover:shadow-elev"
      style={{
        border: `1px solid ${COLOR_ACCENT}1A`,
        boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
      }}
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="font-display text-lg font-bold"
          style={{ color: COLOR_PRIMARY }}
        >
          {title}
        </p>
        {subtitle && (
          <p className="mt-0.5 text-sm" style={{ color: COLOR_SOFT_GREEN }}>
            {subtitle}
          </p>
        )}
      </div>
      <ChevronRight className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
    </button>
  );
}

function EditDialog({
  field,
  value,
  onChange,
  onCancel,
  onSave,
  error,
  saving,
}: {
  field: EditField;
  value: string;
  onChange: (v: string) => void;
  onCancel: () => void;
  onSave: () => void;
  error: string | null;
  saving: boolean;
}) {
  const t = useT();
  const title =
    field === 'nome' ? t('cli.perfil.fieldName') : field === 'email' ? t('cli.perfil.fieldEmail') : t('cli.perfil.fieldPhone');
  const handleChange = (v: string) => {
    if (field === 'telefone') onChange(phoneMask(v));
    else onChange(v);
  };
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[20px] bg-white p-6 shadow-elev"
      >
        <h3
          className="font-display text-xl font-bold"
          style={{ color: COLOR_PRIMARY }}
        >
          {t('ana.edit')} {title}
        </h3>
        <div className="mt-4">
          <input
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={`${t('cli.perfil.enterNew')} ${title}`}
            type={field === 'email' ? 'email' : 'text'}
            inputMode={field === 'telefone' ? 'tel' : 'text'}
            className="w-full border-b bg-transparent py-2 outline-none transition"
            style={{ borderColor: `${COLOR_ACCENT}80`, color: COLOR_PRIMARY }}
            autoFocus
          />
        </div>
        {error && (
          <p className="mt-2 text-sm font-semibold text-status-error">{error}</p>
        )}
        <div className="mt-6 flex gap-3">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 rounded-[15px] py-3 text-sm font-bold disabled:opacity-50"
            style={{
              color: COLOR_PRIMARY,
              border: `1px solid ${COLOR_PRIMARY}1A`,
            }}
          >
            {t('common.cancelar')}
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="flex flex-1 items-center justify-center rounded-[15px] py-3 text-sm font-bold uppercase text-white disabled:opacity-60"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {saving ? (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              t('common.salvar')
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
