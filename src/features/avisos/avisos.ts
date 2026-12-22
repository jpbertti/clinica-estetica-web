// ============================================================================
// Avisos por push no celular (PR B): regras do convite, sem tela.
// ----------------------------------------------------------------------------
// Escopo aprovado em 22/12/2026: convite uma vez no início de cada área
// ("Agora não" esconde por 30 dias), chave fixa no Perfil e no menu da conta;
// no iPhone sem o app instalado, o convite ensina a instalar (o Safari só
// entrega push ao app da Tela de Início, iOS 16.4+).
// ============================================================================

/** "Agora não" esconde o convite por este tempo. */
export const ADIAR_DIAS = 30;
const ADIAR_MS = ADIAR_DIAS * 24 * 60 * 60 * 1000;

export const chaveConvite = (userId: string) => `lembre:convite-avisos:${userId}`;

/** iPhone ou iPad no navegador, sem o app da Tela de Início (aí o push não existe). */
export function iphoneSemApp(ua: string, standalone: boolean, toque: number): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toque > 1);
  return ios && !standalone;
}

export type Convite = 'ativar' | 'instalar' | null;

/** O que o convite mostra: pedir para ativar, ensinar a instalar no iPhone, ou nada. */
export function qualConvite(s: {
  disponivel: boolean;
  ativo: boolean;
  permissao: NotificationPermission | 'unsupported';
  iphoneSemApp: boolean;
  adiadoEm: number | null;
  agora: number;
}): Convite {
  if (s.adiadoEm !== null && s.agora - s.adiadoEm < ADIAR_MS) return null;
  if (s.iphoneSemApp) return 'instalar';
  if (!s.disponivel || s.ativo || s.permissao === 'denied') return null;
  return 'ativar';
}

/** Lê o momento do "Agora não" guardado (null se não há ou é inválido). */
export function lerAdiado(valor: string | null): number | null {
  const n = Number(valor);
  return valor && Number.isFinite(n) && n > 0 ? n : null;
}

const UUID = /^[0-9a-f-]{36}$/i;

/** `?aviso=<id>` do toque num aviso sem link (o service worker abre /?aviso=<id>). */
export function avisoDaBusca(search: string): string | null {
  const id = new URLSearchParams(search).get('aviso');
  return id && UUID.test(id) ? id : null;
}

/** Número de não lidas no ícone do app, onde o aparelho aceita (Badging API). */
export function numeroNoIcone(n: number, nav: Partial<Pick<Navigator, 'setAppBadge' | 'clearAppBadge'>> = navigator) {
  if (n > 0) void nav.setAppBadge?.(n)?.catch?.(() => undefined);
  else void nav.clearAppBadge?.()?.catch?.(() => undefined);
}
