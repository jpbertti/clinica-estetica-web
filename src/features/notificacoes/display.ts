import type { NotificationModel } from '@/types/models';
import type { TParams } from '@/i18n';
import { currency } from '@/utils/format';

/**
 * Convenção de i18n das notificações: ao criar, gravamos em
 * `metadata.i18n = { titleKey, msgKey, params?, dt?, valor? }` além do texto PT
 * em `titulo`/`mensagem` (fallback p/ notificações antigas e legibilidade no banco).
 * Na exibição, renderizamos no idioma atual do usuário. Datas/horas são formatadas
 * a partir de `dt` (ISO) e valores monetários a partir de `valor`.
 */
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
  if (meta.valor != null) p.valor = currency(meta.valor);

  return {
    titulo: meta.titleKey ? t(meta.titleKey, p) : n.titulo,
    mensagem: t(meta.msgKey, p),
  };
}
