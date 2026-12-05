import { Avatar } from '@/components/common/Avatar';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { clientsRepo } from '@/repositories/clients';
import { PEDIDOS_VINCULO_KEY } from '@/components/common/PedidosVinculoCard';
import {
  Bell,
  BellOff,
  Building2,
  Camera,
  CalendarClock,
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
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { phoneMask } from '@/utils/format';
import { baixarMeusDados, excluirMeusDados } from '@/features/lgpd/consent';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT, useI18n } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import toast from 'react-hot-toast';
import { COLOR_WHITE } from '@/theme/tokens';

import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';

type EditField = 'nome' | 'email' | 'telefone';

export default function PerfilPage() {
  const navigate = useNavigate();
  const sairDaConta = useSairDaConta('cliente');
  // Pedidos de clínicas ainda sem resposta (o número aparece no menu).
  const { data: pedidos } = useQuery({
    queryKey: PEDIDOS_VINCULO_KEY,
    queryFn: () => clientsRepo.meusPedidosVinculo(),
    staleTime: 60_000,
  });
  const pedidosPendentes = pedidos?.length ?? 0;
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const PALAVRA_CONFIRMACAO = t('cli.perfil.confirmWord');

  const abrirExclusao = () => setConfirmDelete(true);
  const fecharExclusao = () => setConfirmDelete(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const handleBaixarDados = async () => {
    setUpdating(true);
    try {
      await baixarMeusDados();
      showToast(t('cli.perfil.dataDownloaded'));
    } catch (e: any) {
      showToast(humanizeError(e, t('cli.perfil.exportError')), false);
    } finally {
      setUpdating(false);
    }
  };

  const handleExcluirConta = async () => {
    setDeleting(true);
    try {
      await excluirMeusDados();
      await logout();
      navigate('/login', { replace: true });
    } catch (e: any) {
      setDeleting(false);
      fecharExclusao();
      showToast(humanizeError(e, t('cli.perfil.deleteError')), false);
    }
  };

  const showToast = (msg: string, ok = true) => (ok ? toast.success(msg) : toast.error(msg));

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
      showToast(humanizeError(err, t('cli.perfil.avatarError')), false);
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
      if (!emailValido(value)) {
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
      setEditError(humanizeError(err, t('cli.perfil.updateError')));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl pb-16">
        <div className="gutter pt-6">
          <PageHeader back={() => navigate('/inicio')} title={t('cli.perfil.title')} className="mb-0" />
        </div>

        {/* Foto + "cliente desde" à esquerda; Informações Pessoais à direita */}
        <div className="grid grid-cols-1 gap-8 py-6 md:grid-cols-[420px,1fr] md:items-start px-4 md:px-6 lg:px-8">
          {/* Esquerda: foto, nome e desde quando é cliente */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <div
                className="overflow-hidden rounded-full bg-bg-card shadow-elev" style={{ width: 140, height: 140, border: `4px solid ${COLOR_WHITE}` }}
              >
                <Avatar
                  src={userAvatarUrl}
                  name={userNome ?? t('common.cliente')}
                  size={null}
                  className="h-full w-full text-5xl"
                />
              </div>
              <button type="button"
                onClick={onAvatarClick}
                disabled={updating}
                className="absolute bottom-0 right-0 flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-60 bg-accent shadow-card" style={{ border: `3px solid ${COLOR_WHITE}` }}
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
              className="mt-6 font-display text-2xl font-bold md:text-3xl text-primary"
            >
              {userNome ?? t('cli.perfil.user')}
            </h2>
            <p
              className="mt-2 text-sm italic text-ink-muted/70"
            >
              {formatDate(userCriadoEm)}
            </p>
          </div>

          {/* Direita: título FORA do card (com ícone) + card com os dados */}
          <div>
            <p className="eyebrow">{t('cli.perfil.eyebrowData')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cli.perfil.personalInfo')}</h2>

            <div
              className="mt-4 rounded-2xl bg-bg-card p-4 shadow-card"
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

        <section className="mt-8 px-4 md:px-6 lg:px-8">
          <p className="eyebrow">{t('cli.perfil.eyebrowSettings')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('nav.configuracoes')}</h2>
          <div className="flex flex-col gap-6">
            <MenuList grupo={t('cli.perfil.grpHistory')}>
              <MenuItem icone={<ShoppingBag />} titulo={t('cli.prod.title')} descricao={t('cli.perfil.subProducts')} onClick={() => navigate('/meus-produtos')} />
              <MenuItem icone={<Package />} titulo={t('cli.pkg.title')} descricao={t('cli.perfil.subPackages')} onClick={() => navigate('/meus-pacotes')} />
              <MenuItem icone={<Coins />} titulo={t('cli.fid.title')} descricao={t('cli.fid.subtitle')} onClick={() => navigate('/fidelidade')} />
              <MenuItem icone={<ClipboardList />} titulo={t('cli.fichas.title')} descricao={t('cli.perfil.subForms')} onClick={() => navigate('/minhas-fichas')} />
              <MenuItem icone={<FileSignature />} titulo={t('cli.termos.title')} descricao={t('cli.perfil.subTerms')} onClick={() => navigate('/meus-termos')} />
              <MenuItem icone={<Images />} titulo={t('cli.fotos.title')} descricao={t('cli.perfil.subPhotos')} onClick={() => navigate('/minhas-fotos')} />
              <MenuItem icone={<Star />} titulo={t('cli.perfil.reviewHistory')} descricao={t('cli.perfil.reviewHistorySub')} onClick={() => navigate('/historico-avaliacoes')} />
            </MenuList>

            <MenuList grupo={t('cli.perfil.grpApp')}>
              {canInstall && (
                <MenuItem icone={<Download />} titulo={t('cli.perfil.installTitle')} descricao={t('cli.perfil.installSub')} onClick={promptInstall} />
              )}
              {push.available && (
                <MenuItem
                  icone={push.enabled ? <BellOff /> : <Bell />}
                  titulo={push.enabled ? t('cli.perfil.pushOff') : t('cli.perfil.pushOn')}
                  descricao={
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
                <MenuItem icone={<CalendarClock />} titulo={t('cli.perfil.manageAgenda')} descricao={t('cli.perfil.manageAgendaSub')} onClick={() => navigate('/profissional/gerenciar-agenda')} />
              )}
              {isAdminVal && (
                <>
                  <MenuItem icone={<Megaphone />} titulo={t('cli.perfil.promoManager')} descricao={t('cli.perfil.promoManagerSub')} onClick={() => navigate('/admin/promocoes')} />
                  <MenuItem icone={<ShieldCheck />} titulo={t('cli.perfil.backPanel')} descricao={t('cli.perfil.backPanelSub')} onClick={() => navigate('/admin')} />
                </>
              )}
              <MenuItem icone={<HelpCircle />} titulo={t('cli.help.title')} descricao={t('cli.perfil.helpSub')} onClick={() => navigate('/ajuda-suporte')} />
            </MenuList>

            <MenuList grupo={t('cli.perfil.grpAccount')}>
              <MenuItem
                icone={<Building2 />}
                titulo={t('vinculo.title')}
                descricao={pedidosPendentes ? t('vinculo.menuPending', { n: pedidosPendentes }) : t('vinculo.menuSub')}
                onClick={() => navigate('/pedidos-clinicas')}
              />
              <MenuItem icone={<Lock />} titulo={t('pwd.changeTitle')} descricao={t('cli.perfil.changePwdSub')} onClick={() => navigate('/alterar-senha')} />
              <MenuItem icone={<Download />} titulo={t('cli.perfil.downloadData')} descricao={t('cli.perfil.downloadDataSub')} onClick={handleBaixarDados} />
              <MenuItem perigo icone={<Trash2 />} titulo={t('cli.perfil.deleteAccount')} descricao={t('cli.perfil.deleteAccountSub')} onClick={abrirExclusao} />
              <MenuItem perigo icone={<LogOut />} titulo={t('clogout.confirm')} descricao={t('cli.perfil.logoutSub')} onClick={() => { void sairDaConta(); }} />
            </MenuList>
          </div>
        </section>
      </div>

      {updating && (
        <div className="modal-overlay">
          <Spinner className="text-accent-bright" size="lg" />
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        variant="danger"
        icon={<Trash2 className="h-6 w-6" />}
        title={t('cli.perfil.deleteAccount')}
        message={
          <>
            <p>
              {t('cli.perfil.deleteBody1A')}<strong>{t('cli.perfil.deleteBodyStrong')}</strong>{t('cli.perfil.deleteBody1B')}
            </p>
            <p className="mt-2 text-xs">{t('cli.perfil.deleteBody2')}</p>
          </>
        }
        requireText={PALAVRA_CONFIRMACAO}
        confirmLabel={t('cli.perfil.deletePermanently')}
        loading={deleting}
        onConfirm={handleExcluirConta}
        onCancel={fecharExclusao}
      />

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
          className="meta-label"
        >
          {label}
        </p>
        <p className="mt-1 truncate text-sm text-ink">
          {value}
        </p>
      </div>
      <button type="button"
        onClick={onEdit}
        className="link-action text-sm"
      >
        {t('ana.edit')}
      </button>
    </div>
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
      role="presentation"
      className="modal-overlay"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="modal-panel max-w-md overflow-y-auto p-6"
      >
        <h3
          className="font-display text-xl font-bold text-primary"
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
            className="input-field"
            autoFocus
          />
        </div>
        {error && (
          <p className="mt-2 text-sm font-semibold text-status-error">{error}</p>
        )}
        <div className="mt-6 flex gap-3">
          <button type="button"
            onClick={onCancel}
            disabled={saving}
            className="inline-flex items-center justify-center flex-1 rounded-xl h-11 text-sm font-semibold disabled:opacity-50 text-accent hover:bg-accent/10"
          >
            {t('common.cancelar')}
          </button>
          <button type="button"
            onClick={onSave}
            disabled={saving}
            className="flex flex-1 items-center justify-center rounded-xl h-11 text-sm font-semibold text-white disabled:opacity-60 bg-primary"
          >
            {saving ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('common.salvar')
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
