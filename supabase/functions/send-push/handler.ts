// ============================================================================
// send-push: a regra, sem Deno (testada em src/edge/sendPush.test.ts).
// ----------------------------------------------------------------------------
// Recebe o aviso (do gatilho trg_notificacao_push ou de um teste manual),
// lê os aparelhos inscritos das pessoas e entrega cada um pelo seu caminho:
//   web     → Web Push (VAPID), o PWA instalado ou o navegador;
//   android → FCM;
//   ios     → FCM (que repassa ao APNs).
// Plataforma sem entregador configurado (sem VAPID ou sem FCM) conta em
// `semEntregador` e não derruba as outras. Aparelho morto é apagado.
// ============================================================================
import type { MensagemFcm, ResultadoEnvio } from '../_shared/fcm.ts';

export type Plataforma = 'web' | 'android' | 'ios';

export interface Inscricao {
  id: string;
  plataforma: Plataforma;
  endpoint: string | null;
  p256dh: string | null;
  auth: string | null;
  token: string | null;
}

export type Aviso = MensagemFcm;

export interface DepsPush {
  listar: (userIds: string[]) => Promise<Inscricao[]>;
  /** null quando faltam as chaves VAPID. */
  web: ((sub: { endpoint: string; p256dh: string; auth: string }, aviso: Aviso) => Promise<ResultadoEnvio>) | null;
  /** null enquanto não houver o secret FCM_SERVICE_ACCOUNT. */
  fcm: ((token: string, aviso: Aviso) => Promise<ResultadoEnvio>) | null;
  apagar: (ids: string[]) => Promise<void>;
  marcarUso: (ids: string[]) => Promise<void>;
  log?: (msg: string) => void;
}

export interface Resumo {
  inscricoes: number;
  enviados: number;
  removidos: number;
  falhas: number;
  semEntregador: number;
}

const UUID = /^[0-9a-f-]{36}$/i;
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const caminhoDoApp = (v: unknown) =>
  typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') && v.length <= 500 ? v : null;

/** Lê o pedido; null se não houver para quem mandar. */
export function lerPedido(pedido: unknown): { userIds: string[]; aviso: Aviso } | null {
  if (!pedido || typeof pedido !== 'object') return null;
  const p = pedido as Record<string, unknown>;
  const userIds = [
    ...(typeof p.userId === 'string' ? [p.userId] : []),
    ...(Array.isArray(p.userIds) ? p.userIds.filter((x): x is string => typeof x === 'string') : []),
  ].filter((id) => UUID.test(id));
  if (userIds.length === 0) return null;
  const naoLidas = typeof p.naoLidas === 'number' && Number.isFinite(p.naoLidas) && p.naoLidas >= 0 ? Math.floor(p.naoLidas) : null;
  return {
    userIds: [...new Set(userIds)],
    aviso: {
      title: texto(p.title, 200) || 'Lembrê',
      body: texto(p.body, 1000),
      url: caminhoDoApp(p.url),
      tipo: texto(p.tipo, 60) || null,
      notificacaoId: typeof p.notificacaoId === 'string' && UUID.test(p.notificacaoId) ? p.notificacaoId : null,
      naoLidas,
    },
  };
}

/** O que o service worker do PWA recebe (public/sw.js). */
export function conteudoWeb(a: Aviso): string {
  return JSON.stringify({
    title: a.title,
    body: a.body,
    url: a.url,
    tipo: a.tipo,
    id: a.notificacaoId,
    naoLidas: a.naoLidas,
  });
}

export async function enviarPush(pedido: unknown, deps: DepsPush): Promise<{ status: number; corpo: Resumo | { error: string } }> {
  const lido = lerPedido(pedido);
  if (!lido) return { status: 400, corpo: { error: 'userId/userIds obrigatório' } };

  const subs = await deps.listar(lido.userIds);
  const resumo: Resumo = { inscricoes: subs.length, enviados: 0, removidos: 0, falhas: 0, semEntregador: 0 };
  const mortas: string[] = [];
  const usadas: string[] = [];

  for (const s of subs) {
    let r: ResultadoEnvio | null = null;
    try {
      if (s.plataforma === 'web') {
        if (deps.web && s.endpoint && s.p256dh && s.auth) {
          r = await deps.web({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, lido.aviso);
        }
      } else if (deps.fcm && s.token) {
        r = await deps.fcm(s.token, lido.aviso);
      }
    } catch (e) {
      deps.log?.(`[send-push] falha (${s.plataforma}): ${e instanceof Error ? e.message : String(e)}`);
      r = 'falha';
    }
    if (r === null) resumo.semEntregador++;
    else if (r === 'enviado') {
      resumo.enviados++;
      usadas.push(s.id);
    } else if (r === 'morto') mortas.push(s.id);
    else resumo.falhas++;
  }

  if (mortas.length > 0) {
    await deps.apagar(mortas);
    resumo.removidos = mortas.length;
  }
  if (usadas.length > 0) await deps.marcarUso(usadas);
  return { status: 200, corpo: resumo };
}
