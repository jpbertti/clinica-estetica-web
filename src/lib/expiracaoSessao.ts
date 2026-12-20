import { apagarLocal, gravarLocal, lerLocal } from '@/lib/armazenamento';

/**
 * Fim da sessão no navegador: a conta sai quando o navegador é fechado ou
 * depois de 12 horas sem uso.
 *
 * - Navegador fechado: um cookie sem validade ("de sessão") marca que o
 *   navegador continua aberto. Ele vale para todas as abas e some quando o
 *   navegador fecha. Ao abrir de novo, há sessão salva e não há o cookie: sai.
 *   Se o navegador restaura as abas ("continuar de onde parou"), ele também
 *   restaura o cookie; aí vale só o limite de inatividade.
 * - Inatividade: o último uso (toque, clique, tecla, rolagem) fica no
 *   localStorage, comum às abas. Uso em qualquer aba conta para todas.
 *
 * Exceção: no app instalado (PWA aberto pelo ícone, no celular ou no
 * computador) a sessão fica até a pessoa sair. Lá, fechar o app pelo
 * alternador conta como fechar o navegador, e entrar a cada abertura cansaria.
 *
 * O Supabase continua guardando a sessão no localStorage; aqui só se decide
 * quando apagá-la.
 */

export const LIMITE_INATIVO_MS = 12 * 60 * 60 * 1000;
/** Gravar o último uso no máximo uma vez por minuto. */
const INTERVALO_GRAVACAO_MS = 60 * 1000;
const COOKIE = 'lembre_aberto';
const CHAVE_ATIVIDADE = 'lembre:ultimaAtividade';

export type MotivoFim = 'navegador_fechado' | 'inativo';

/** Decide se a sessão salva deve acabar. */
export function motivoParaEncerrar(
  agora: number,
  {
    navegadorAberto,
    ultimaAtividade,
    appInstalado = false,
  }: { navegadorAberto: boolean; ultimaAtividade: number | null; appInstalado?: boolean },
): MotivoFim | null {
  if (appInstalado) return null;
  if (!navegadorAberto) return 'navegador_fechado';
  if (ultimaAtividade === null || agora - ultimaAtividade > LIMITE_INATIVO_MS) return 'inativo';
  return null;
}

/** Há uma sessão do Supabase salva neste navegador (sem ler o Supabase). */
export function temSessaoSalva(): boolean {
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) return true;
    }
  } catch {
    return false; // sem localStorage: sem sessão salva
  }
  return false;
}

/** Grava um cookie; devolve false quando o navegador não deixa. */
function gravarCookie(valor: string): boolean {
  try {
    document.cookie = valor;
    return true;
  } catch {
    return false;
  }
}

/** Aberto como app instalado (ícone na tela inicial), não numa aba do navegador. */
export function appInstalado(): boolean {
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
    if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
    return (navigator as Navigator & { standalone?: boolean }).standalone === true; // iPhone
  } catch {
    return false;
  }
}

function navegadorAberto(): boolean {
  try {
    return document.cookie.split(';').some((c) => c.trim().startsWith(`${COOKIE}=`));
  } catch {
    return false;
  }
}

function ultimaAtividade(): number | null {
  const n = Number(lerLocal(CHAVE_ATIVIDADE));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Motivo para encerrar a sessão salva agora, ou null se ela continua. */
export function sessaoVencida(agora = Date.now()): MotivoFim | null {
  return motivoParaEncerrar(agora, {
    navegadorAberto: navegadorAberto(),
    ultimaAtividade: ultimaAtividade(),
    appInstalado: appInstalado(),
  });
}

/** Marca o navegador aberto e o uso agora (ao entrar e ao confirmar a sessão). */
export function marcarSessaoAtiva(agora = Date.now()): void {
  // Sem cookies, o navegador fechado parece fechado: a sessão acaba na próxima carga.
  const seguro = location.protocol === 'https:' ? '; Secure' : '';
  gravarCookie(`${COOKIE}=1; path=/; SameSite=Lax${seguro}`);
  gravarLocal(CHAVE_ATIVIDADE, String(agora));
}

/** Ao sair: apaga as marcas. */
export function limparMarcasSessao(): void {
  gravarCookie(`${COOKIE}=; path=/; Max-Age=0; SameSite=Lax`);
  apagarLocal(CHAVE_ATIVIDADE);
}

const EVENTOS_DE_USO = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

/**
 * Observa o uso enquanto há login: grava o último uso (no máximo uma vez por
 * minuto) e confere a cada minuto e ao voltar para a aba. Passado o limite,
 * chama `encerrar` uma vez. Devolve a função que para de observar. No app
 * instalado não observa: lá a sessão fica até a pessoa sair.
 */
export function vigiarInatividade(encerrar: (motivo: MotivoFim) => void): () => void {
  if (appInstalado()) return () => {};
  let ultimaGravacao = 0;
  let encerrado = false;

  const conferir = () => {
    if (encerrado) return true;
    const motivo = motivoParaEncerrar(Date.now(), { navegadorAberto: true, ultimaAtividade: ultimaAtividade() });
    if (motivo) {
      encerrado = true;
      encerrar(motivo);
    }
    return encerrado;
  };

  const usou = () => {
    const agora = Date.now();
    if (agora - ultimaGravacao < INTERVALO_GRAVACAO_MS) return;
    // Volta depois de muito tempo parada: confere antes de contar o uso.
    if (conferir()) return;
    ultimaGravacao = agora;
    gravarLocal(CHAVE_ATIVIDADE, String(agora));
  };

  const aoVoltar = () => {
    if (document.visibilityState === 'visible') usou();
  };

  EVENTOS_DE_USO.forEach((e) => window.addEventListener(e, usou, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', aoVoltar);
  const timer = window.setInterval(conferir, INTERVALO_GRAVACAO_MS);

  return () => {
    EVENTOS_DE_USO.forEach((e) => window.removeEventListener(e, usou, { capture: true }));
    document.removeEventListener('visibilitychange', aoVoltar);
    window.clearInterval(timer);
  };
}
