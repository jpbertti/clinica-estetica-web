// ============================================================================
// FCM (Firebase Cloud Messaging), API HTTP v1: push do app nativo.
// ----------------------------------------------------------------------------
// Entrega no Android e no iPhone (o FCM repassa ao APNs) e serve para app em
// React Native ou Capacitor. Fica desligado até existir o secret
// FCM_SERVICE_ACCOUNT (o JSON da conta de serviço do projeto no Firebase).
//
// Fluxo: assina um JWT (RS256) com a chave da conta de serviço, troca por um
// token de acesso do Google (vale 1 h, guardado em memória) e chama
// messages:send com o token do aparelho.
// Sem Deno aqui: roda igual no Node, nos testes de src/edge/.
// ============================================================================

export interface ContaServico {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface MensagemFcm {
  title: string;
  body: string;
  url: string | null;
  tipo: string | null;
  notificacaoId: string | null;
  naoLidas: number | null;
}

export type ResultadoEnvio = 'enviado' | 'morto' | 'falha';

type Buscar = (url: string, init: RequestInit) => Promise<Response>;

const ESCOPO = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Lê o JSON da conta de serviço; null se faltar ou estiver incompleto. */
export function lerContaServico(json: string | undefined | null): ContaServico | null {
  if (!json) return null;
  try {
    const c = JSON.parse(json) as Partial<ContaServico>;
    if (!c.project_id || !c.client_email || !c.private_key) return null;
    return { project_id: c.project_id, client_email: c.client_email, private_key: c.private_key };
  } catch {
    return null;
  }
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const textoB64url = (s: string) => b64url(new TextEncoder().encode(s));

function pemParaPkcs8(pem: string): ArrayBuffer {
  const corpo = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  const bin = atob(corpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** JWT assinado que o Google troca por um token de acesso. */
export async function assinarJwt(conta: ContaServico, agoraSeg: number): Promise<string> {
  const cabecalho = textoB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const dados = textoB64url(JSON.stringify({
    iss: conta.client_email,
    scope: ESCOPO,
    aud: TOKEN_URL,
    iat: agoraSeg,
    exp: agoraSeg + 3600,
  }));
  const chave = await crypto.subtle.importKey(
    'pkcs8',
    pemParaPkcs8(conta.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const assinatura = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(`${cabecalho}.${dados}`));
  return `${cabecalho}.${dados}.${b64url(new Uint8Array(assinatura))}`;
}

/** O corpo do messages:send: aviso visível + dados para abrir a tela certa. */
export function corpoFcm(token: string, m: MensagemFcm) {
  const data: Record<string, string> = {};
  if (m.url) data.url = m.url;
  if (m.tipo) data.tipo = m.tipo;
  if (m.notificacaoId) data.notificacaoId = m.notificacaoId;
  return {
    message: {
      token,
      notification: { title: m.title, body: m.body },
      data,
      android: { priority: 'high', notification: m.tipo ? { tag: m.tipo } : {} },
      apns: { payload: { aps: m.naoLidas == null ? { sound: 'default' } : { sound: 'default', badge: m.naoLidas } } },
    },
  };
}

/**
 * Cria o entregador do FCM. O token de acesso fica guardado até 5 min antes de
 * vencer. 404, ou 400 dizendo que o token não vale mais, é aparelho morto.
 */
export function criarEnviadorFcm(conta: ContaServico, buscar: Buscar = fetch, agora: () => number = Date.now) {
  let acesso: { token: string; vence: number } | null = null;

  async function tokenDeAcesso(): Promise<string> {
    if (acesso && acesso.vence - 300_000 > agora()) return acesso.token;
    const jwt = await assinarJwt(conta, Math.floor(agora() / 1000));
    const r = await buscar(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
    });
    if (!r.ok) throw new Error(`fcm_token_${r.status}`);
    const j = (await r.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) throw new Error('fcm_token_vazio');
    acesso = { token: j.access_token, vence: agora() + (j.expires_in ?? 3600) * 1000 };
    return acesso.token;
  }

  return async function enviarFcm(tokenAparelho: string, m: MensagemFcm): Promise<ResultadoEnvio> {
    const r = await buscar(`https://fcm.googleapis.com/v1/projects/${conta.project_id}/messages:send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await tokenDeAcesso()}` },
      body: JSON.stringify(corpoFcm(tokenAparelho, m)),
    });
    if (r.ok) return 'enviado';
    const texto = await r.text().catch(() => '');
    if (r.status === 404 || (r.status === 400 && /UNREGISTERED|not a valid FCM registration token/i.test(texto))) {
      return 'morto';
    }
    return 'falha';
  };
}
