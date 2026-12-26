import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { apagarLocal, gravarLocal, lerLocal } from '@/lib/armazenamento';
import { clinicasRepo } from '@/repositories/clinicas';
import { notificationsRepo } from '@/repositories/notifications';
import type { ClinicaAcesso, UserType } from '@/types/models';
import { captureError, setMonitoringUser } from '@/lib/monitoring';
import { identifyUser, resetAnalytics, track } from '@/lib/analytics';
import { disablePush } from '@/lib/push';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { t } from '@/i18n';
import type { TablesUpdate } from '@/types/database';
import { AppError, unwrap } from '@/lib/appError';
import { tipoDoErro } from '@/lib/errors';
import { precisaCodigo, verificarCodigo } from '@/lib/mfa';
import {
  limparMarcasSessao,
  marcarSessaoAtiva,
  sessaoVencida,
  temSessaoSalva,
  vigiarInatividade,
} from '@/lib/expiracaoSessao';
import toast from 'react-hot-toast';
import { atualizarTelas } from '@/lib/queryClient';
import { apagarRascunhos, limparRascunhosVencidos } from '@/lib/rascunho';

/** Para de observar o uso (enquanto há login, vigiarInatividade fica ligado). */
let pararVigia: (() => void) | null = null;

const ACTIVE_CLINIC_KEY = 'admin_active_clinica_id';

interface AuthState {
  isAuthenticated: boolean;
  recoveryMode: boolean;
  /**
   * Senha certa, mas a pessoa ligou a verificação em duas etapas e ainda falta
   * o código do app autenticador. Até digitar, o app só mostra /verificar-codigo.
   */
  mfaPendente: boolean;
  ready: boolean;

  userId: string | null;
  userNome: string | null;
  userEmail: string | null;
  userTelefone: string | null;
  userTipo: UserType | null;
  userCargo: string | null;
  userAvatarUrl: string | null;
  userCriadoEm: string | null;
  /** AAAA-MM-DD (item 12.3). */
  userNascimento: string | null;

  /** Clínicas em que o profissional/admin atua (junção `profissional_clinicas`). */
  clinicasAcessiveis: ClinicaAcesso[];
  /** Clínica selecionada no shell admin/profissional. null para super_admin/cliente. */
  clinicaAtivaId: string | null;
  /** Permissões do profissional na clínica ativa (mapa de flags). Admin tem tudo. */
  permissoesAtivas: Record<string, boolean>;

  /**
   * Há login salvo, mas a internet ou o servidor não deixou ler a conta (T-07).
   * Não é "sem login": o guard mostra o aviso com "Tentar de novo".
   */
  falhaDaSessao: unknown;
  initialize: () => Promise<void>;
  /** Lê de novo o login salvo e a conta. */
  retomarSessao: () => Promise<void>;
  clearRecoveryMode: () => void;
  // `captchaToken`: token do Turnstile (hooks/useCaptcha). O Supabase Auth o
  // exige no login, cadastro e recuperação quando o CAPTCHA está ligado no painel.
  // Retorna 'codigo' quando a conta tem 2FA e falta o código do app autenticador.
  login: (email: string, password: string, captchaToken?: string) => Promise<'ok' | 'codigo'>;
  /** Confere o código de 6 dígitos do app autenticador e conclui a entrada. */
  verificarCodigo2fa: (codigo: string) => Promise<void>;
  /** Carrega perfil e clínicas e marca a sessão como autenticada (fim do login). */
  concluirEntrada: (user?: User) => Promise<void>;
  register: (data: {
    nome: string;
    email: string;
    telefone?: string;
    /** AAAA-MM-DD, opcional (item 12.3). */
    dataNascimento?: string;
    password: string;
    /** Versão dos termos aceita no cadastro. */
    aceiteTermos?: string;
    captchaToken?: string;
    /** `entrou`: a conta já nasceu com login (confirmação de e-mail desligada). */
  }) => Promise<{ entrou: boolean }>;
  requestPasswordRecovery: (email: string, captchaToken?: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string, captchaToken?: string) => Promise<void>;
  /**
   * Sai da conta. `soNeste`: encerra só a sessão deste navegador (fim por
   * tempo); sem ele, o Supabase encerra as sessões da conta.
   */
  logout: (opcoes?: { soNeste?: boolean }) => Promise<void>;
  refreshProfile: (presetUser?: User) => Promise<boolean>;
  /** Recarrega `clinicasAcessiveis` do BD para o user atual. */
  refreshClinicas: () => Promise<void>;
  /** Recarrega as permissões do profissional para a clínica ativa. */
  refreshPermissoes: () => Promise<void>;
  /** true se o profissional tem a permissão (admin/super sempre true). */
  hasPermissao: (key: string) => boolean;
  /** Define qual clínica está ativa no shell admin/profissional (persiste). */
  setClinicaAtiva: (clinicaId: string | null) => void;
  updateProfile: (input: {
    nome?: string;
    email?: string;
    telefone?: string;
    cargo?: string;
    /** AAAA-MM-DD; null apaga. */
    dataNascimento?: string | null;
  }) => Promise<void>;
  uploadAvatar: (file: File) => Promise<void>;
  /** Tira a foto do próprio perfil (avatar vazio). */
  removerAvatar: () => Promise<void>;
  isAdmin: () => boolean;
  isProfissional: () => boolean;
  isSuperAdmin: () => boolean;
  /** Retorna a `ClinicaAcesso` ativa atual, se houver. */
  getClinicaAtiva: () => ClinicaAcesso | null;
}


/** Já salvou: se a releitura falhar, a tela segue com o que tinha em vez de dizer que não salvou. */
const relerPerfil = () => useAuth.getState().refreshProfile().catch((e: unknown) => captureError(e, { onde: 'auth.relerPerfil' }));

export const useAuth = create<AuthState>((set, get) => ({
  isAuthenticated: false,
  recoveryMode: false,
  falhaDaSessao: null,
  mfaPendente: false,
  ready: false,
  userId: null,
  userNome: null,
  userEmail: null,
  userTelefone: null,
  userTipo: null,
  userCargo: null,
  userAvatarUrl: null,
  userCriadoEm: null,
  userNascimento: null,
  clinicasAcessiveis: [],
  clinicaAtivaId: null,
  permissoesAtivas: {},

  initialize: async () => {
    // Navegador fechado desde o último uso ou 12 h parado: a sessão salva acaba
    // antes de ser lida (lib/expiracaoSessao).
    if (temSessaoSalva() && sessaoVencida()) {
      await supabase.auth.signOut({ scope: 'local' }).catch((e) => captureError(e, { onde: 'auth.sessaoVencida' }));
      limparMarcasSessao();
    }
    limparRascunhosVencidos();
    await get().retomarSessao();
    set({ ready: true });

    supabase.auth.onAuthStateChange((event, session) => {
      // IMPORTANTE: NÃO chamar funções do supabase (getUser/getSession/queries)
      // diretamente aqui dentro — isso trava o lock interno do GoTrue e pendura
      // todas as queries seguintes ("fica carregando"). Deferimos com setTimeout
      // (roda após o callback liberar o lock) e usamos a `session` recebida.
      if (event === 'SIGNED_OUT') {
        pararVigia?.();
        pararVigia = null;
        limparMarcasSessao();
        set({
          isAuthenticated: false,
          recoveryMode: false,
          falhaDaSessao: null,
          mfaPendente: false,
          userId: null,
          userNome: null,
          userEmail: null,
          userTelefone: null,
          userTipo: null,
          userCargo: null,
          userAvatarUrl: null,
          userCriadoEm: null,
          userNascimento: null,
          clinicasAcessiveis: [],
          clinicaAtivaId: null,
          permissoesAtivas: {},
        });
        apagarLocal(ACTIVE_CLINIC_KEY);
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        set({ recoveryMode: true });
        return;
      }
      if (
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') &&
        session?.user
      ) {
        const user = session.user;
        if (event === 'SIGNED_IN') marcarSessaoAtiva();
        pararVigia ??= vigiarInatividade(() => {
          toast(t('autenticacao.sessaoEncerrada'));
          void get().logout({ soNeste: true });
        });
        setTimeout(() => {
          void (async () => {
            // Conta com 2FA e sessão só com a senha: espera o código do app.
            if (await precisaCodigo().catch(() => false)) {
              if (!get().mfaPendente) set({ mfaPendente: true, isAuthenticated: false });
              return;
            }
            if (get().mfaPendente) set({ mfaPendente: false });
            // Em refresh de token do MESMO usuário, o perfil não mudou — só
            // garante o estado autenticado, sem refazer as queries.
            if (get().userId !== user.id || get().falhaDaSessao) {
              const ok = await get().refreshProfile(user);
              // Conta desativada/excluída → refreshProfile já deslogou; não autentica.
              if (!ok) return;
              await get().refreshClinicas();
              set({ falhaDaSessao: null });
            }
            // No refresh do token (a cada hora) nada muda: sem set, ninguém redesenha (item 26).
            if (!get().isAuthenticated || get().recoveryMode) {
              set({ isAuthenticated: true, recoveryMode: false });
            }
          })().catch((e: unknown) => {
            if (!get().isAuthenticated) set({ falhaDaSessao: e });
          });
        }, 0);
      }
    });
  },

  retomarSessao: async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      // Sem internet, o login vencido não renova; ele continua salvo e volta depois.
      if (!data.session && error && temSessaoSalva()) throw error;
      if (data.session) marcarSessaoAtiva();
      if (data.session && (await precisaCodigo().catch(() => false))) {
        set({ mfaPendente: true });
      } else if (data.session) {
        // Conta inativa/excluída: o refreshProfile já deslogou; não autentica.
        if (await get().refreshProfile(data.session.user)) {
          await get().refreshClinicas();
          set({ isAuthenticated: true });
        }
      }
      set({ falhaDaSessao: null });
    } catch (e) {
      set({ falhaDaSessao: e });
    }
  },

  clearRecoveryMode: () => set({ recoveryMode: false }),

  refreshProfile: async (presetUser?: User) => {
    // Usa o usuário da sessão quando disponível (evita getUser(), que dentro do
    // onAuthStateChange causaria deadlock). Só chama getUser() fora desse fluxo.
    let user = presetUser ?? null;
    if (!user) {
      const { data: userData } = await supabase.auth.getUser();
      user = userData.user;
    }
    if (!user) return false;
    const profile = await unwrap(supabase
      .from('perfis')
      .select('id, nome_completo, email, telefone, tipo, cargo, avatar_url, ativo, criado_em, data_nascimento')
      .eq('id', user.id)
      .maybeSingle());

    // Falha de rede ou do servidor já saiu daqui como erro: só encerra quem o banco disse que não existe.
    // Conta excluída/anonimizada (ativo=false) ou sem perfil → encerra a sessão.
    // Evita "entrar" num perfil vazio depois da autoexclusão (LGPD).
    if (!profile || profile.ativo === false) {
      await supabase.auth.signOut().catch((e) => captureError(e, { onde: 'auth.perfilInativo.signOut' }));
      set({
        isAuthenticated: false,
        mfaPendente: false,
        userId: null,
        userNome: null,
        userEmail: null,
        userTelefone: null,
        userTipo: null,
        userCargo: null,
        userAvatarUrl: null,
        userCriadoEm: null,
        userNascimento: null,
        clinicasAcessiveis: [],
        clinicaAtivaId: null,
        permissoesAtivas: {},
      });
      setMonitoringUser(null);
      return false;
    }

    set({
      userId: user.id,
      userNome: profile?.nome_completo ?? user.user_metadata?.nome ?? '',
      userEmail: user.email ?? '',
      userTelefone: profile?.telefone ?? null,
      userTipo: (profile?.tipo as UserType) ?? 'cliente',
      userCargo: profile?.cargo ?? null,
      userAvatarUrl: profile?.avatar_url ?? null,
      userCriadoEm: profile?.criado_em ?? user.created_at ?? null,
      userNascimento: profile?.data_nascimento ?? null,
    });

    // Observabilidade: associa o usuário a erros (Sentry) e eventos (PostHog).
    // Só o id: e-mail e nome não vão para terceiros (item 2.9).
    setMonitoringUser({ id: user.id });
    identifyUser(user.id);
    return true;
  },

  refreshClinicas: async () => {
    const uid = get().userId;
    if (!uid) {
      set({ clinicasAcessiveis: [], clinicaAtivaId: null });
      return;
    }
    // Super-admin e cliente não têm vínculos por design.
    const tipo = get().userTipo;
    if (tipo === 'cliente' || tipo === 'super_admin') {
      set({ clinicasAcessiveis: [], clinicaAtivaId: null });
      return;
    }
    try {
      const lista = await clinicasRepo.listAcessosOf(uid);
      // Restaura clínica ativa do storage se ainda for válida; senão pega a
      // primeira (ou null se nenhum vínculo).
      const saved = lerLocal(ACTIVE_CLINIC_KEY);
      const active =
        (saved && lista.find((c) => c.clinicaId === saved)?.clinicaId) ??
        lista[0]?.clinicaId ??
        null;
      set({ clinicasAcessiveis: lista, clinicaAtivaId: active });
      await get().refreshPermissoes();
    } catch (e) {
      // Sem a lista a equipe veria um painel vazio. Quem já tem a lista segue com ela.
      if (get().clinicasAcessiveis.length === 0) throw e;
      captureError(e, { onde: 'auth.clinicas' });
    }
  },

  refreshPermissoes: async () => {
    const uid = get().userId;
    const clinicaId = get().clinicaAtivaId;
    const tipo = get().userTipo;
    // Admin/super não dependem do mapa (têm tudo); cliente não se aplica.
    if (!uid || !clinicaId || tipo !== 'profissional') {
      set({ permissoesAtivas: {} });
      return;
    }
    try {
      // Import dinâmico: o repositório de profissionais só baixa para quem é profissional.
      const { professionalsRepo } = await import('@/repositories/professionals');
      const p = await professionalsRepo.getPermissoes(uid, clinicaId);
      set({ permissoesAtivas: p ?? {} });
    } catch (e) {
      set({ permissoesAtivas: {} });
      captureError(e, { onde: 'auth.permissoes' });
    }
  },

  hasPermissao: (key) => {
    const t = get().userTipo;
    if (t === 'admin' || t === 'administrador' || t === 'super_admin') return true;
    return !!get().permissoesAtivas[key];
  },

  setClinicaAtiva: (clinicaId) => {
    set({ clinicaAtivaId: clinicaId });
    if (clinicaId) gravarLocal(ACTIVE_CLINIC_KEY, clinicaId);
    else apagarLocal(ACTIVE_CLINIC_KEY);
    void get().refreshPermissoes();
  },

  getClinicaAtiva: () => {
    const id = get().clinicaAtivaId;
    if (!id) return null;
    return get().clinicasAcessiveis.find((c) => c.clinicaId === id) ?? null;
  },

  updateProfile: async (input) => {
    const userId = get().userId;
    if (!userId) throw new Error(t('erro.sessao'));
    const updates: TablesUpdate<'perfis'> = {};
    if (input.nome !== undefined) updates.nome_completo = input.nome;
    if (input.telefone !== undefined) updates.telefone = input.telefone;
    if (input.cargo !== undefined) updates.cargo = input.cargo;
    if (input.dataNascimento !== undefined) updates.data_nascimento = input.dataNascimento;
    if (Object.keys(updates).length > 0) {
      await unwrap(supabase.from('perfis').update(updates).eq('id', userId));
    }
    if (input.email !== undefined) {
      await unwrap(supabase.auth.updateUser({ email: input.email }));
    }
    await relerPerfil();
  },

  uploadAvatar: async (original) => {
    const userId = get().userId;
    if (!userId) throw new Error(t('erro.sessao'));
    // Bucket `perfis`, na pasta da própria pessoa (item 2.7).
    const url = await enviarImagemPublica('perfis', userId, original, { prefixo: 'avatar', maxDim: 512 });
    const { error: perfilErr } = await supabase.from('perfis').update({ avatar_url: url }).eq('id', userId);
    if (perfilErr) throw perfilErr;
    await relerPerfil();
    void atualizarTelas();
  },

  removerAvatar: async () => {
    const userId = get().userId;
    if (!userId) throw new Error(t('erro.sessao'));
    const { error: perfilErr } = await supabase.from('perfis').update({ avatar_url: null }).eq('id', userId);
    if (perfilErr) throw perfilErr;
    await relerPerfil();
    void atualizarTelas();
  },

  login: async (email, password, captchaToken) => {
    const data = await unwrap(supabase.auth.signInWithPassword({ email, password, options: { captchaToken } }));
    if (await precisaCodigo()) {
      set({ mfaPendente: true });
      return 'codigo';
    }
    await get().concluirEntrada(data.user ?? undefined);
    return 'ok';
  },

  verificarCodigo2fa: async (codigo) => {
    await verificarCodigo(codigo);
    await get().concluirEntrada();
  },

  concluirEntrada: async (user) => {
    // refreshProfile bloqueia conta inativa/excluída (desloga e retorna false).
    const ok = await get().refreshProfile(user);
    if (!ok) {
      throw new Error(t('erro.semConta'));
    }
    await get().refreshClinicas();
    set({ isAuthenticated: true, mfaPendente: false });
    track('login', { tipo: get().userTipo });
    // Boas-vindas do Lembrê (uma vez só; best-effort) — mensagem por papel.
    {
      const uid = get().userId;
      const tipo = get().userTipo;
      if (uid && tipo === 'cliente') {
        notificationsRepo.ensureWelcome(uid, get().userNome).catch(() => {});
      } else if (uid && (tipo === 'admin' || tipo === 'profissional')) {
        notificationsRepo.ensureWelcomeAdmin(uid, get().userNome).catch(() => {});
      }
    }
  },

  register: async ({ nome, email, telefone, dataNascimento, password, aceiteTermos, captchaToken }) => {
    // O tipo não vai no cadastro: o banco cria toda conta nova como cliente.
    const criada = await unwrap(supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          nome_completo: nome,
          telefone,
          // O banco grava o aceite junto com a conta: com a confirmação de e-mail
          // ligada ainda não há login para chamar registrar_consentimento (T-70).
          ...(aceiteTermos ? { aceite_termos: aceiteTermos } : {}),
          // O banco (handle_new_user) só grava uma data válida.
          ...(dataNascimento ? { data_nascimento: dataNascimento } : {}),
        },
        captchaToken,
      },
    }));
    return { entrou: !!criada?.session };
  },

  requestPasswordRecovery: async (email, captchaToken) => {
    const redirectTo = `${window.location.origin}/redefinir-senha`;
    await unwrap(supabase.auth.resetPasswordForEmail(email, { redirectTo, captchaToken }));
  },

  updatePassword: async (newPassword) => {
    await unwrap(supabase.auth.updateUser({ password: newPassword }));
    set({ recoveryMode: false });
  },

  changePassword: async (currentPassword, newPassword, captchaToken) => {
    const email = get().userEmail;
    if (!email) throw new Error(t('erro.sessao'));
    // Confere a senha atual entrando de novo com ela. O login recente também é o
    // que o Supabase exige para trocar a senha com "Secure password change" ligado.
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
      options: { captchaToken },
    });
    if (error) {
      // Só credencial errada vira "senha atual incorreta"; CAPTCHA e limite seguem como são.
      if (tipoDoErro(error) === 'login') throw new Error(t('erro.senhaAtual'));
      throw AppError.de(error);
    }
    // Atualiza para nova senha
    await unwrap(supabase.auth.updateUser({ password: newPassword }));
  },

  logout: async (opcoes) => {
    // Desliga o push deste aparelho enquanto a sessão ainda vale (a exclusão
    // da inscrição passa pela RLS da própria conta). Sem isso, os avisos da
    // pessoa seguiriam chegando a quem usar o navegador depois (C22).
    // Segue saindo mesmo se falhar; o erro fica registrado.
    await disablePush().catch((e) => captureError(e, { onde: 'logout.disablePush' }));
    // SEMPRE limpa o estado local primeiro — assim, mesmo que signOut falhe (rede,
    // sessão expirada, etc.) o usuário sai da conta no app.
    set({
      isAuthenticated: false,
      recoveryMode: false,
      mfaPendente: false,
      userId: null,
      userNome: null,
      userEmail: null,
      userTelefone: null,
      userTipo: null,
      userCargo: null,
      userAvatarUrl: null,
      userCriadoEm: null,
      userNascimento: null,
      clinicasAcessiveis: [],
      clinicaAtivaId: null,
      permissoesAtivas: {},
    });
    apagarLocal(ACTIVE_CLINIC_KEY);
    // Saiu por tempo: o que estava digitado espera a mesma conta voltar (até um dia).
    if (!opcoes?.soNeste) apagarRascunhos();
    track('logout');
    setMonitoringUser(null);
    resetAnalytics();
    try {
      await supabase.auth.signOut(opcoes?.soNeste === true ? { scope: 'local' } : undefined);
    } catch (e) {
      // Já limpamos o estado local; ignorar erros de signOut (sessão pode já estar
      // inválida no servidor).
      console.warn('signOut error (ignorado):', e);
    }
  },

  isAdmin: () => {
    const t = get().userTipo;
    return t === 'admin' || t === 'administrador';
  },
  isProfissional: () => get().userTipo === 'profissional',
  isSuperAdmin: () => get().userTipo === 'super_admin',
}));
