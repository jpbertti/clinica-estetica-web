import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { clinicasRepo } from '@/repositories/clinicas';
import { notificationsRepo } from '@/repositories/notifications';
import type { ClinicaAcesso, UserType } from '@/types/models';
import { setMonitoringUser } from '@/lib/monitoring';
import { identifyUser, resetAnalytics, track } from '@/lib/analytics';
import { otimizarImagem } from '@/features/fotos/utils/compressImage';
import { disablePush } from '@/lib/push';

const ACTIVE_CLINIC_KEY = 'admin_active_clinica_id';

interface AuthState {
  isAuthenticated: boolean;
  recoveryMode: boolean;
  ready: boolean;

  userId: string | null;
  userNome: string | null;
  userEmail: string | null;
  userTelefone: string | null;
  userTipo: UserType | null;
  userCargo: string | null;
  userAvatarUrl: string | null;
  userCriadoEm: string | null;

  /** Clínicas em que o profissional/admin atua (junção `profissional_clinicas`). */
  clinicasAcessiveis: ClinicaAcesso[];
  /** Clínica selecionada no shell admin/profissional. null para super_admin/cliente. */
  clinicaAtivaId: string | null;
  /** Permissões do profissional na clínica ativa (mapa de flags). Admin tem tudo. */
  permissoesAtivas: Record<string, boolean>;

  initialize: () => Promise<void>;
  clearRecoveryMode: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (data: {
    nome: string;
    email: string;
    telefone?: string;
    password: string;
  }) => Promise<void>;
  requestPasswordRecovery: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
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
  }) => Promise<void>;
  uploadAvatar: (file: File) => Promise<void>;
  isAdmin: () => boolean;
  isProfissional: () => boolean;
  isSuperAdmin: () => boolean;
  /** Retorna a `ClinicaAcesso` ativa atual, se houver. */
  getClinicaAtiva: () => ClinicaAcesso | null;
}


export const useAuth = create<AuthState>((set, get) => ({
  isAuthenticated: false,
  recoveryMode: false,
  ready: false,
  userId: null,
  userNome: null,
  userEmail: null,
  userTelefone: null,
  userTipo: null,
  userCargo: null,
  userAvatarUrl: null,
  userCriadoEm: null,
  clinicasAcessiveis: [],
  clinicaAtivaId: null,
  permissoesAtivas: {},

  initialize: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      const ok = await get().refreshProfile(data.session.user);
      // Conta inativa/excluída → refreshProfile já deslogou; não autentica.
      if (ok) {
        await get().refreshClinicas();
        set({ isAuthenticated: true });
      }
    }
    set({ ready: true });

    supabase.auth.onAuthStateChange((event, session) => {
      // IMPORTANTE: NÃO chamar funções do supabase (getUser/getSession/queries)
      // diretamente aqui dentro — isso trava o lock interno do GoTrue e pendura
      // todas as queries seguintes ("fica carregando"). Deferimos com setTimeout
      // (roda após o callback liberar o lock) e usamos a `session` recebida.
      if (event === 'SIGNED_OUT') {
        set({
          isAuthenticated: false,
          recoveryMode: false,
          userId: null,
          userNome: null,
          userEmail: null,
          userTelefone: null,
          userTipo: null,
          userCargo: null,
          userAvatarUrl: null,
          userCriadoEm: null,
          clinicasAcessiveis: [],
          clinicaAtivaId: null,
          permissoesAtivas: {},
        });
        try { window.localStorage.removeItem(ACTIVE_CLINIC_KEY); } catch { /* ignore */ }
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
        setTimeout(() => {
          void (async () => {
            // Em refresh de token do MESMO usuário, o perfil não mudou — só
            // garante o estado autenticado, sem refazer as queries.
            if (get().userId !== user.id) {
              const ok = await get().refreshProfile(user);
              // Conta desativada/excluída → refreshProfile já deslogou; não autentica.
              if (!ok) return;
              await get().refreshClinicas();
            }
            // No refresh do token (a cada hora) nada muda: sem set, ninguém redesenha (item 26).
            if (!get().isAuthenticated || get().recoveryMode) {
              set({ isAuthenticated: true, recoveryMode: false });
            }
          })();
        }, 0);
      }
    });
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
    const { data: profile } = await supabase
      .from('perfis')
      .select('id, nome_completo, email, telefone, tipo, cargo, avatar_url, ativo, criado_em')
      .eq('id', user.id)
      .maybeSingle();

    // Conta excluída/anonimizada (ativo=false) ou sem perfil → encerra a sessão.
    // Evita "entrar" num perfil vazio depois da autoexclusão (LGPD).
    if (!profile || profile.ativo === false) {
      try { await supabase.auth.signOut(); } catch { /* ignore */ }
      set({
        isAuthenticated: false,
        userId: null,
        userNome: null,
        userEmail: null,
        userTelefone: null,
        userTipo: null,
        userCargo: null,
        userAvatarUrl: null,
        userCriadoEm: null,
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
    });

    // Observabilidade: associa o usuário a erros (Sentry) e eventos (PostHog).
    setMonitoringUser({ id: user.id, email: user.email });
    identifyUser(user.id, {
      email: user.email,
      nome: profile?.nome_completo ?? null,
      tipo: (profile?.tipo as string) ?? null,
      clinicaId: get().clinicaAtivaId,
    });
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
      let saved: string | null = null;
      try { saved = window.localStorage.getItem(ACTIVE_CLINIC_KEY); } catch { /* ignore */ }
      const active =
        (saved && lista.find((c) => c.clinicaId === saved)?.clinicaId) ??
        lista[0]?.clinicaId ??
        null;
      set({ clinicasAcessiveis: lista, clinicaAtivaId: active });
      await get().refreshPermissoes();
    } catch (e) {
      console.warn('refreshClinicas:', e);
      set({ clinicasAcessiveis: [], clinicaAtivaId: null });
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
    } catch {
      set({ permissoesAtivas: {} });
    }
  },

  hasPermissao: (key) => {
    const t = get().userTipo;
    if (t === 'admin' || t === 'administrador' || t === 'super_admin') return true;
    return !!get().permissoesAtivas[key];
  },

  setClinicaAtiva: (clinicaId) => {
    set({ clinicaAtivaId: clinicaId });
    try {
      if (clinicaId) window.localStorage.setItem(ACTIVE_CLINIC_KEY, clinicaId);
      else window.localStorage.removeItem(ACTIVE_CLINIC_KEY);
    } catch { /* ignore */ }
    void get().refreshPermissoes();
  },

  getClinicaAtiva: () => {
    const id = get().clinicaAtivaId;
    if (!id) return null;
    return get().clinicasAcessiveis.find((c) => c.clinicaId === id) ?? null;
  },

  updateProfile: async (input) => {
    const userId = get().userId;
    if (!userId) throw new Error('Usuário não autenticado.');
    const updates: any = {};
    if (input.nome !== undefined) updates.nome_completo = input.nome;
    if (input.telefone !== undefined) updates.telefone = input.telefone;
    if (input.cargo !== undefined) updates.cargo = input.cargo;
    if (Object.keys(updates).length > 0) {
      const { error } = await supabase.from('perfis').update(updates).eq('id', userId);
      if (error) throw error;
    }
    if (input.email !== undefined) {
      const { error } = await supabase.auth.updateUser({ email: input.email });
      if (error) throw error;
    }
    await get().refreshProfile();
  },

  uploadAvatar: async (original) => {
    const userId = get().userId;
    if (!userId) throw new Error('Usuário não autenticado.');
    const file = await otimizarImagem(original, 512);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    // Usa o bucket `perfis` — o mesmo de profissionais/clientes (os antigos
    // `avatares`/`avatars` não existem no projeto → "Bucket not found").
    const fileName = `avatar_${userId}_${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('perfis').upload(fileName, file, {
      cacheControl: '3600',
      upsert: true,
    });
    if (upErr) throw upErr;
    const { data } = supabase.storage.from('perfis').getPublicUrl(fileName);
    const { error: perfilErr } = await supabase.from('perfis').update({ avatar_url: data.publicUrl }).eq('id', userId);
    if (perfilErr) throw perfilErr;
    await get().refreshProfile();
  },

  login: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    // refreshProfile bloqueia conta inativa/excluída (desloga e retorna false).
    const ok = await get().refreshProfile(data.user ?? undefined);
    if (!ok) {
      throw new Error('Não há nenhuma conta ativa com este e-mail. Cadastre-se para continuar.');
    }
    await get().refreshClinicas();
    set({ isAuthenticated: true });
    track('login', { tipo: get().userTipo });
    // Boas-vindas da Vellora (uma vez só; best-effort) — mensagem por papel.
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

  register: async ({ nome, email, telefone, password }) => {
    // O tipo não vai no cadastro: o banco cria toda conta nova como cliente.
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          nome_completo: nome,
          telefone,
        },
      },
    });
    if (error) throw error;
  },

  requestPasswordRecovery: async (email) => {
    const redirectTo = `${window.location.origin}/redefinir-senha`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  },

  updatePassword: async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    set({ recoveryMode: false });
  },

  changePassword: async (currentPassword, newPassword) => {
    const email = get().userEmail;
    if (!email) throw new Error('Sessão expirada.');
    // Valida senha atual tentando logar
    const { error: loginErr } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    });
    if (loginErr) {
      throw new Error('Senha atual incorreta.');
    }
    // Atualiza para nova senha
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  },

  logout: async () => {
    // Desliga o push deste aparelho enquanto a sessão ainda vale (a exclusão
    // da inscrição passa pela RLS da própria conta). Sem isso, os avisos da
    // pessoa seguiriam chegando a quem usar o navegador depois (C22).
    try { await disablePush(); } catch { /* segue saindo mesmo assim */ }
    // SEMPRE limpa o estado local primeiro — assim, mesmo que signOut falhe (rede,
    // sessão expirada, etc.) o usuário sai da conta no app.
    set({
      isAuthenticated: false,
      recoveryMode: false,
      userId: null,
      userNome: null,
      userEmail: null,
      userTelefone: null,
      userTipo: null,
      userCargo: null,
      userAvatarUrl: null,
      userCriadoEm: null,
      clinicasAcessiveis: [],
      clinicaAtivaId: null,
      permissoesAtivas: {},
    });
    try { window.localStorage.removeItem(ACTIVE_CLINIC_KEY); } catch { /* ignore */ }
    track('logout');
    setMonitoringUser(null);
    resetAnalytics();
    try {
      await supabase.auth.signOut();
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
