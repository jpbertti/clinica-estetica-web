import { Avatar } from '@/components/common/Avatar';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { clientsRepo } from '@/repositories/clients';
import { perfilRepo } from '@/repositories/perfil';
import { PEDIDOS_VINCULO_KEY } from '@/components/common/PedidosVinculoCard';
import { Bell, BellOff, Camera, CalendarClock, CalendarDays, Download, Megaphone, ShieldCheck, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { cpfOculto, dataBR, dataLonga, mascaraTelefone } from '@/utils/format';
import { baixarMeusDados, excluirMeusDados } from '@/features/lgpd/consent';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT, useI18n } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, confirmar } from '@/components/dialogs/ConfirmDialog';
import toast from 'react-hot-toast';
import { COLOR_WHITE } from '@/theme/tokens';

import { humanizeError } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';
import { hojeLocal, NASCIMENTO_MIN, nascimentoValido } from '@/features/aniversarios/nascimento';

const Lapis = iconeSistema('lapis');
const Sair = iconeSistema('sair');
const Excluir = iconeSistema('excluir');
const Baixar = iconeSistema('download');
const DuasEtapas = iconeSistema('duas-etapas');
const TrocarSenha = iconeSistema('trocar-senha');
const Clinicas = iconeSistema('clinicas');
const Suporte = iconeSistema('suporte');
const Avaliacoes = iconeSistema('vazio-avaliacoes');
const Orcamentos = iconeSistema('orcamentos');
const Orientacao = iconeSistema('orientacao-pos-atendimento');
const Evolucao = iconeSistema('minha-evolucao');
const FotosAntesDepois = iconeSistema('antes-depois-fotos');
const Termo = iconeSistema('termo-consentimento');
const Fichas = iconeSistema('vazio-fichas-cliente');
const Fidelidade = iconeSistema('vazio-fidelidade');
const Pacotes = iconeSistema('vazio-pacotes');
const VendaProdutos = iconeSistema('venda-produtos');
const Usuario = iconeSistema('user');
const Email = iconeSistema('email');
const Telefone = iconeSistema('telefone');
const Aniversario = iconeSistema('aniversario');
const Documento = iconeSistema('documento');
const Confirmados = iconeSistema('calendario-confirmado');

type Dados = { nome: string; email: string; telefone: string; nascimento: string };

export default function PerfilPage() {
  const navigate = useNavigate();
  const sairDaConta = useSairDaConta('cliente');
  // Pedidos de clínicas ainda sem resposta (o número aparece no menu).
  const { data: pedidos } = useQuery({
    ...DE_APOIO,
    queryKey: PEDIDOS_VINCULO_KEY,
    queryFn: () => clientsRepo.meusPedidosVinculo(),
    staleTime: 60_000,
  });
  const pedidosPendentes = pedidos?.length ?? 0;
  // Segunda linha dos dados: CPF (só o meio aparece) e atendimentos concluídos.
  const meuId = useAuth((s) => s.userId);
  const { data: cpf } = useQuery({
    ...DE_APOIO,
    queryKey: ['perfil', 'cpf', meuId],
    queryFn: () => perfilRepo.getCpf(meuId as string),
    enabled: !!meuId,
  });
  const { data: atendimentos } = useQuery({
    ...DE_APOIO,
    queryKey: ['perfil', 'atendimentos', meuId],
    queryFn: () => perfilRepo.contarAtendimentos(meuId as string),
    enabled: !!meuId,
  });
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const {
    userNome,
    userEmail,
    userTelefone,
    userAvatarUrl,
    userCriadoEm,
    userNascimento,
    uploadAvatar,
    removerAvatar,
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
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<Dados>({ nome: '', email: '', telefone: '', nascimento: '' });
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const PALAVRA_CONFIRMACAO = t('appCliente.perfil.confirmWord');

  const abrirExclusao = () => setConfirmDelete(true);
  const fecharExclusao = () => setConfirmDelete(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const handleBaixarDados = async () => {
    setUpdating(true);
    try {
      await baixarMeusDados();
      showToast(t('appCliente.perfil.dataDownloaded'));
    } catch (e) {
      showToast(humanizeError(e, t('appCliente.perfil.exportError')), false);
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
    } catch (e) {
      setDeleting(false);
      fecharExclusao();
      showToast(humanizeError(e, t('appCliente.perfil.deleteError')), false);
    }
  };

  const showToast = (msg: string, ok = true) => (ok ? toast.success(msg) : toast.error(msg));

  const formatDate = (iso: string | null) => {
    const fmt = (d: Date) => dataLonga(d, lang);
    if (!iso) return fmt(new Date('2024-03-14T00:00:00'));
    try {
      return fmt(new Date(iso));
    } catch {
      return fmt(new Date('2024-03-14T00:00:00'));
    }
  };

  const onAvatarClick = () => fileRef.current?.click();

  const tirarFoto = async () => {
    setUpdating(true);
    try {
      await removerAvatar();
      showToast(t('formulario.photoRemoved'));
    } catch (err) {
      showToast(humanizeError(err, t('appCliente.perfil.avatarError')), false);
    } finally {
      setUpdating(false);
    }
  };

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUpdating(true);
    try {
      await uploadAvatar(file);
      showToast(t('appCliente.perfil.avatarUpdated'));
    } catch (err) {
      showToast(humanizeError(err, t('appCliente.perfil.avatarError')), false);
    } finally {
      setUpdating(false);
    }
  };

  const abrirEdicao = () => {
    setEditError(null);
    setForm({
      nome: userNome ?? '',
      email: userEmail ?? '',
      telefone: userTelefone ? mascaraTelefone(userTelefone) : '',
      nascimento: userNascimento ?? '',
    });
    setEditando(true);
  };

  /** Salva só o que mudou, com as mesmas regras de antes para cada campo. */
  const salvarEdicao = async () => {
    const nome = form.nome.trim();
    const email = form.email.trim();
    const telefone = form.telefone.replace(/\D/g, '');
    setEditError(null);

    const mudou: { nome?: string; email?: string; telefone?: string; dataNascimento?: string | null } = {};
    if (nome !== (userNome ?? '')) {
      if (nome.length < 2) return setEditError(t('appCliente.perfil.invalidName'));
      mudou.nome = nome;
    }
    if (email !== (userEmail ?? '')) {
      if (!emailValido(email)) return setEditError(t('appCliente.perfil.invalidEmail'));
      mudou.email = email;
    }
    if (telefone !== (userTelefone ?? '').replace(/\D/g, '')) {
      if (telefone.length < 10) return setEditError(t('appCliente.perfil.invalidPhone'));
      mudou.telefone = telefone;
    }
    // A data de nascimento entra uma vez só: depois de salva, não muda mais.
    if (!userNascimento && form.nascimento) {
      if (!nascimentoValido(form.nascimento, hojeLocal())) return setEditError(t('appCliente.perfil.invalidBirth'));
      mudou.dataNascimento = form.nascimento;
    }
    if (Object.keys(mudou).length === 0) {
      setEditando(false);
      return;
    }

    if (mudou.dataNascimento) {
      const ok = await confirmar({
        title: t('appCliente.perfil.birthConfirmTitle'),
        message: t('appCliente.perfil.birthConfirmBody', { data: dataBR(mudou.dataNascimento) }),
        confirmLabel: t('appCliente.perfil.birthConfirmOk'),
        cancelLabel: t('comum.voltar'),
      });
      if (!ok) return;
    }

    setUpdating(true);
    try {
      await updateProfile(mudou);
      showToast(t('appCliente.perfil.updated'));
      setEditando(false);
    } catch (err) {
      setEditError(humanizeError(err, t('appCliente.perfil.updateError')));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl pb-16">
        {/* Topo com folhas (DESIGN.md › Topo da área da cliente), com o cartão do perfil dentro. */}
        <TopoFolhas
          voltar={() => navigate('/inicio')}
          titulo={t('appCliente.perfil.title')}
          subtitulo={t('appCliente.perfil.subtitle')}
        >

          {/* Cartão de perfil: foto, nome e desde quando é cliente */}
          <div className="px-4 pb-6 pt-4 md:px-8 md:pb-8">
          <div className="flex items-center gap-5 rounded-2xl bg-bg-card/85 p-5 shadow-card backdrop-blur-sm sm:gap-8 sm:px-8 sm:py-6">
            <div className="relative shrink-0">
              <div
                className="h-24 w-24 overflow-hidden rounded-full bg-bg-card shadow-elev sm:h-32 sm:w-32"
                style={{ border: `4px solid ${COLOR_WHITE}` }}
              >
                <Avatar
                  src={userAvatarUrl}
                  name={userNome ?? t('comum.cliente')}
                  size={null}
                  className="h-full w-full text-4xl sm:text-5xl"
                />
              </div>
              <button type="button"
                onClick={onAvatarClick}
                disabled={updating}
                className="absolute -bottom-1 -right-1 flex h-10 w-10 items-center justify-center rounded-full bg-accent shadow-card disabled:opacity-60 sm:h-12 sm:w-12"
                style={{ border: `3px solid ${COLOR_WHITE}` }}
                aria-label={t('appCliente.perfil.changePhoto')}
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
            <span aria-hidden className="hidden h-20 w-px shrink-0 bg-accent/40 sm:block" />
            <div className="min-w-0">
              <h2 className="break-words font-display text-2xl font-bold text-primary sm:text-3xl">
                {userNome ?? t('appCliente.perfil.user')}
              </h2>
              {/* "Cliente desde" em cima e a data embaixo, alinhados; a data não quebra. */}
              <p className="mt-2 flex items-start gap-2 text-sm text-ink-muted sm:text-base">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-accent sm:mt-1" aria-hidden />
                <span className="min-w-0">
                  <span className="block">{t('appCliente.perfil.clientSincePrefix').trim()}</span>
                  <span className="block whitespace-nowrap">{formatDate(userCriadoEm)}</span>
                </span>
              </p>
              {userAvatarUrl && <RemoverFoto onClick={() => void tirarFoto()} disabled={updating} className="mt-1" />}
            </div>
          </div>
          </div>
        </TopoFolhas>

        <div className="gutter space-y-10 pt-6">

          {/* Informações pessoais lado a lado (empilham no celular) */}
          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="eyebrow">{t('appCliente.perfil.eyebrowData')}</p>
                <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.perfil.personalInfo')}</h2>
              </div>
              <Button variant="outline" size="sm" leftIcon={<Lapis />} onClick={abrirEdicao}>
                {t('appCliente.perfil.editData')}
              </Button>
            </div>
            <div className="mt-4 divide-y divide-divider rounded-2xl bg-bg-card shadow-card">
              <dl className="grid divide-y divide-divider md:grid-cols-3 md:divide-x md:divide-y-0">
                <InfoCelula
                  icone={<Usuario />}
                  label={t('appCliente.perfil.fullName')}
                  value={userNome ?? t('appCliente.prod.notInformed')}
                />
                <InfoCelula
                  icone={<Email />}
                  label={t('senha.emailLabel')}
                  value={userEmail ?? t('appCliente.prod.notInformed')}
                />
                <InfoCelula
                  icone={<Telefone />}
                  label={t('appCliente.perfil.phoneLabel')}
                  value={userTelefone ? mascaraTelefone(userTelefone) : t('appCliente.prod.notInformed')}
                />
              </dl>
              <dl className="grid divide-y divide-divider md:grid-cols-3 md:divide-x md:divide-y-0">
                <InfoCelula
                  icone={<Aniversario />}
                  label={t('appCliente.perfil.birthLabel')}
                  value={userNascimento ? dataBR(userNascimento) : t('appCliente.prod.notInformed')}
                />
                <InfoCelula
                  icone={<Documento />}
                  label={t('appCliente.perfil.cpfLabel')}
                  value={cpf === undefined ? '…' : cpfOculto(cpf) ?? t('appCliente.prod.notInformed')}
                />
                <InfoCelula
                  icone={<Confirmados />}
                  label={t('appCliente.perfil.servicesDone')}
                  value={
                    atendimentos === undefined
                      ? '…'
                      : atendimentos === 0
                        ? t('appCliente.perfil.servicesNone')
                        : atendimentos === 1
                          ? t('appCliente.perfil.servicesOne')
                          : t('appCliente.perfil.servicesN', { n: atendimentos })
                  }
                />
              </dl>
            </div>
          </section>

          {/* Configurações por categoria; excluir e sair à parte, em vermelho */}
          <section>
            <p className="eyebrow">{t('appCliente.perfil.eyebrowSettings')}</p>
            <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('navegacao.configuracoes')}</h2>
            <div className="flex flex-col gap-6">
              <MenuList variante="grade" grupo={t('appCliente.perfil.grpHistory')}>
                <MenuItem icone={<VendaProdutos />} titulo={t('appCliente.prod.title')} descricao={t('appCliente.perfil.subProducts')} onClick={() => navigate('/meus-produtos')} />
                <MenuItem icone={<Pacotes />} titulo={t('appCliente.pkg.title')} descricao={t('appCliente.perfil.subPackages')} onClick={() => navigate('/meus-pacotes')} />
                <MenuItem icone={<Fidelidade />} titulo={t('appCliente.fid.title')} descricao={t('appCliente.fid.subtitle')} onClick={() => navigate('/fidelidade')} />
                <MenuItem icone={<Fichas />} titulo={t('appCliente.fichas.title')} descricao={t('appCliente.perfil.subForms')} onClick={() => navigate('/minhas-fichas')} />
                <MenuItem icone={<Termo />} titulo={t('appCliente.termos.title')} descricao={t('appCliente.perfil.subTerms')} onClick={() => navigate('/meus-termos')} />
                <MenuItem icone={<FotosAntesDepois />} titulo={t('appCliente.fotos.title')} descricao={t('appCliente.perfil.subPhotos')} onClick={() => navigate('/minhas-fotos')} />
                <MenuItem icone={<Evolucao />} titulo={t('appCliente.evolucoes.title')} descricao={t('appCliente.perfil.subEvolucoes')} onClick={() => navigate('/minhas-evolucoes')} />
                <MenuItem icone={<Orientacao />} titulo={t('orientacoes.minhasTitulo')} descricao={t('orientacoes.menuSubCliente')} onClick={() => navigate('/minhas-orientacoes')} />
                <MenuItem icone={<Orcamentos />} titulo={t('orcamento.meusTitulo')} descricao={t('appCliente.perfil.subOrcamentos')} onClick={() => navigate('/meus-orcamentos')} />
                <MenuItem icone={<Avaliacoes />} titulo={t('appCliente.perfil.reviewHistory')} descricao={t('appCliente.perfil.reviewHistorySub')} onClick={() => navigate('/historico-avaliacoes')} />
              </MenuList>

              <MenuList grupo={t('appCliente.perfil.grpApp')}>
                {canInstall && (
                  <MenuItem icone={<Download />} titulo={t('appCliente.perfil.installTitle')} descricao={t('appCliente.perfil.installSub')} onClick={promptInstall} />
                )}
                {push.available && (
                  <MenuItem
                    icone={push.enabled ? <BellOff /> : <Bell />}
                    titulo={push.enabled ? t('appCliente.perfil.pushOff') : t('appCliente.perfil.pushOn')}
                    descricao={
                      push.busy
                        ? t('appCliente.perfil.processing')
                        : push.enabled
                          ? t('appCliente.perfil.pushOnSub')
                          : t('appCliente.perfil.pushOffSub')
                    }
                    onClick={push.toggle}
                  />
                )}
                {isProfVal && (
                  <MenuItem icone={<CalendarClock />} titulo={t('appCliente.perfil.manageAgenda')} descricao={t('appCliente.perfil.manageAgendaSub')} onClick={() => navigate('/profissional/gerenciar-agenda')} />
                )}
                {isAdminVal && (
                  <>
                    <MenuItem icone={<Megaphone />} titulo={t('appCliente.perfil.promoManager')} descricao={t('appCliente.perfil.promoManagerSub')} onClick={() => navigate('/admin/promocoes')} />
                    <MenuItem icone={<ShieldCheck />} titulo={t('appCliente.perfil.backPanel')} descricao={t('appCliente.perfil.backPanelSub')} onClick={() => navigate('/admin')} />
                  </>
                )}
                <MenuItem icone={<Suporte />} titulo={t('appCliente.help.title')} descricao={t('appCliente.perfil.helpSub')} onClick={() => navigate('/ajuda-suporte')} />
              </MenuList>

              <MenuList grupo={t('appCliente.perfil.grpAccount')}>
                <MenuItem
                  icone={<Clinicas />}
                  titulo={t('pedidosVinculo.title')}
                  descricao={pedidosPendentes ? t('pedidosVinculo.menuPending', { n: pedidosPendentes }) : t('pedidosVinculo.menuSub')}
                  onClick={() => navigate('/pedidos-clinicas')}
                />
                <MenuItem icone={<TrocarSenha />} titulo={t('senha.changeTitle')} descricao={t('appCliente.perfil.changePwdSub')} onClick={() => navigate('/alterar-senha')} />
                <MenuItem icone={<DuasEtapas />} titulo={t('senha.doisFatores.title')} descricao={t('senha.doisFatores.menuDesc')} onClick={() => navigate('/verificacao-duas-etapas')} />
                <MenuItem icone={<Baixar />} titulo={t('appCliente.perfil.downloadData')} descricao={t('appCliente.perfil.downloadDataSub')} onClick={handleBaixarDados} />
              </MenuList>

              <MenuList variante="perigo" className="mt-2">
                <MenuItem perigo icone={<Excluir />} titulo={t('appCliente.perfil.deleteAccount')} descricao={t('appCliente.perfil.deleteAccountSub')} onClick={abrirExclusao} />
                <MenuItem perigo icone={<Sair />} titulo={t('sair.botaoPerfil')} descricao={t('appCliente.perfil.logoutSub')} onClick={() => { void sairDaConta(); }} />
              </MenuList>
            </div>
          </section>
        </div>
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
        title={t('appCliente.perfil.deleteAccount')}
        message={
          <>
            <p>
              {t('appCliente.perfil.deleteBody1A')}<strong>{t('appCliente.perfil.deleteBodyStrong')}</strong>{t('appCliente.perfil.deleteBody1B')}
            </p>
            <p className="mt-2 text-xs">{t('appCliente.perfil.deleteBody2')}</p>
          </>
        }
        requireText={PALAVRA_CONFIRMACAO}
        confirmLabel={t('appCliente.perfil.deletePermanently')}
        loading={deleting}
        onConfirm={handleExcluirConta}
        onCancel={fecharExclusao}
      />

      {editando && (
        <EditDialog
          value={form}
          onChange={setForm}
          onCancel={() => setEditando(false)}
          onSave={salvarEdicao}
          nascimentoTravado={!!userNascimento}
          error={editError}
          saving={updating}
        />
      )}
    </div>
  );
}

function InfoCelula({ icone, label, value }: { icone: ReactNode; label: string; value: string }) {
  return (
    // Dentro da <dl>, cada grupo só pode ter <dt> e <dd>: o ícone entra no próprio <dt>.
    <div className="relative min-w-0 py-4 pl-16 pr-4">
      <dt className="meta-label ml-1">
        <span aria-hidden className="absolute left-4 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
          {icone}
        </span>
        {label}
      </dt>
      <dd className="ml-1 mt-1 truncate text-base font-medium text-ink" title={value}>{value}</dd>
    </div>
  );
}

function EditDialog({
  value,
  onChange,
  onCancel,
  onSave,
  nascimentoTravado,
  error,
  saving,
}: {
  value: Dados;
  onChange: (v: Dados) => void;
  onCancel: () => void;
  onSave: () => void;
  /** Já salva uma vez: a data de nascimento não muda mais. */
  nascimentoTravado: boolean;
  error: string | null;
  saving: boolean;
}) {
  const t = useT();
  const campos: { k: keyof Dados; label: string; type: string; inputMode: 'text' | 'email' | 'tel'; autoComplete: string; hint?: string }[] = [
    { k: 'nome', label: t('appCliente.perfil.fullName'), type: 'text', inputMode: 'text', autoComplete: 'name' },
    { k: 'email', label: t('senha.emailLabel'), type: 'email', inputMode: 'email', autoComplete: 'email' },
    { k: 'telefone', label: t('appCliente.perfil.phoneLabel'), type: 'text', inputMode: 'tel', autoComplete: 'tel' },
    { k: 'nascimento', label: t('appCliente.perfil.birthLabel'), type: 'date', inputMode: 'text', autoComplete: 'bday', hint: t(nascimentoTravado ? 'appCliente.perfil.birthLocked' : 'appCliente.perfil.birthHint') },
  ];
  return (
    <div
      role="presentation"
      className="modal-overlay"
      onClick={onCancel}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="editar-dados-titulo"
        onClick={(e) => e.stopPropagation()}
        noValidate
        onSubmit={(e) => { e.preventDefault(); onSave(); }}
        className="modal-panel max-w-md overflow-y-auto p-6"
      >
        <h3 id="editar-dados-titulo" className="font-display text-xl font-bold text-primary">
          {t('appCliente.perfil.editData')}
        </h3>
        <div className="mt-4 space-y-4">
          {campos.map((c, i) => (
            <label key={c.k} className="block">
              <span className="meta-label">{c.label}</span>
              <input
                value={value[c.k]}
                onChange={(e) => onChange({ ...value, [c.k]: c.k === 'telefone' ? mascaraTelefone(e.target.value) : e.target.value })}
                type={c.type}
                inputMode={c.inputMode}
                autoComplete={c.autoComplete}
                className="input-field mt-1"
                autoFocus={i === 0}
                disabled={c.k === 'nascimento' && nascimentoTravado}
                {...(c.type === 'date' ? { min: NASCIMENTO_MIN, max: hojeLocal() } : {})}
              />
              {c.hint && <span className="mt-1 block text-xs text-ink-muted">{c.hint}</span>}
            </label>
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-status-error">{error}</p>
        )}
        <div className="mt-6 flex gap-3">
          <Button type="button" variant="cancel" className="flex-1" onClick={onCancel} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button type="submit" className="flex-1" loading={saving}>
            {t('comum.salvar')}
          </Button>
        </div>
      </form>
    </div>
  );
}
