import type { NotificationModel } from '@/types/models';
import type { TParams } from '@/i18n';
import { moeda } from '@/utils/format';

/**
 * Convenção de i18n das notificações: ao criar, gravamos em
 * `metadata.i18n = { titleKey, msgKey, params?, dt?, valor? }` além do texto PT
 * em `titulo`/`mensagem` (fallback p/ notificações antigas e legibilidade no banco).
 * Na exibição, renderizamos no idioma atual do usuário. Datas/horas são formatadas
 * a partir de `dt` (ISO) e valores monetários a partir de `valor`.
 */
/**
 * As notificações já gravadas no banco (e a função `fn_fidelidade_notificar`)
 * usam o namespace antigo `notif.`; desde a 7.11 as chaves são `notificacoes.`.
 */
export function chaveNotificacao(chave: string): string {
  return chave.startsWith('notif.') ? `notificacoes.${chave.slice('notif.'.length)}` : chave;
}

interface NotifI18n {
  titleKey?: string;
  msgKey?: string;
  params?: TParams;
  dt?: string;
  valor?: number;
}

export function renderNotif(
  n: NotificationModel,
  lang: string,
  t: (key: string, params?: TParams) => string,
): { titulo: string; mensagem: string } {
  const meta = (n.metadata as { i18n?: NotifI18n } | null | undefined)?.i18n;
  if (!meta?.msgKey) return { titulo: n.titulo, mensagem: n.mensagem };

  const p: TParams = { ...(meta.params ?? {}) };
  if (meta.dt) {
    const d = new Date(meta.dt);
    p.date = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }).format(d);
    p.time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(d);
  }
  if (meta.valor != null) p.valor = moeda(meta.valor);

  return {
    titulo: meta.titleKey ? t(chaveNotificacao(meta.titleKey), p) : n.titulo,
    mensagem: t(chaveNotificacao(meta.msgKey), p),
  };
}
