// ============================================================================
// Web Push (PWA) — inscrição do navegador para notificações push.
// ----------------------------------------------------------------------------
// Fluxo: garante o service worker → pede permissão → assina no PushManager com
// a chave pública VAPID → envia o endpoint + chaves para o backend (tabela
// push_subscriptions). O envio em si é feito pela Edge Function `send-push`.
// ============================================================================
import { pushSubscriptionsRepo } from '@/repositories/pushSubscriptions';

/** Chave pública VAPID (base64url). Sem ela, o push fica indisponível. */
const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';

/** Suporte do navegador a Web Push (SW + PushManager + Notification). */
export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Há chave VAPID configurada no build? (sem ela, não dá para assinar) */
export function isPushConfigured(): boolean {
  return VAPID_PUBLIC_KEY.length > 0;
}

/** Estado atual da permissão de notificações ('default' | 'granted' | 'denied'). */
export function pushPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

/** Converte a chave VAPID base64url para o Uint8Array exigido pelo PushManager. */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalized);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * Garante um service worker ativo para assinar o push. Em produção o SW já é
 * registrado no boot; aqui usamos o registro pronto ou registramos sob demanda.
 */
async function ensureRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

/** Lê p256dh/auth de uma PushSubscription (vêm em base64url no toJSON). */
function extractKeys(sub: PushSubscription): { p256dh: string; auth: string } | null {
  const json = sub.toJSON();
  const keys = json.keys as { p256dh?: string; auth?: string } | undefined;
  if (!keys?.p256dh || !keys?.auth) return null;
  return { p256dh: keys.p256dh, auth: keys.auth };
}

/** Existe inscrição ativa neste dispositivo? */
export async function isSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return !!sub;
}

/**
 * Ativa o push: pede permissão, assina e salva a inscrição no backend.
 * Lança Error com mensagem amigável em caso de falha (sem suporte, permissão
 * negada, VAPID ausente, etc.).
 */
export async function enablePush(userId: string): Promise<void> {
  if (!isPushSupported()) throw new Error('Seu navegador não suporta notificações push.');
  if (!isPushConfigured()) throw new Error('Notificações push não estão configuradas no servidor.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permissão de notificações negada. Habilite nas configurações do navegador.');
  }

  const reg = await ensureRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const keys = extractKeys(sub);
  if (!keys) {
    await sub.unsubscribe().catch(() => {});
    throw new Error('Não foi possível obter as chaves da inscrição.');
  }

  await pushSubscriptionsRepo.upsert(userId, {
    endpoint: sub.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    userAgent: navigator.userAgent,
  });
}

/** Desativa o push neste dispositivo: cancela a inscrição e remove do backend. */
export async function disablePush(): Promise<void> {
  if (!isPushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  await pushSubscriptionsRepo.removeByEndpoint(endpoint).catch(() => {});
}
