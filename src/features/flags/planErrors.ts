import { t } from '@/i18n';

/**
 * Mapeia erros de enforcement de plano para mensagens amigáveis.
 *
 * Os triggers do backend (database/migration_plan_enforcement.sql) lançam tokens
 * estáveis no `message` da exceção: `plan_limit_admins:N`, `plan_limit_profissionais:N`
 * e `plan_feature_required:<feature>`. Aqui traduzimos esses tokens; para qualquer
 * outro erro retornamos `null` (o chamador segue com o tratamento padrão).
 */
export function planErrorMessage(err: unknown): string | null {
  const msg = (err as { message?: string } | null)?.message ?? String(err ?? '');
  if (msg.includes('plan_limit_admins')) return t('plan.err.admins');
  if (msg.includes('plan_limit_profissionais')) return t('plan.err.profissionais');
  if (msg.includes('plan_feature_required:pacotes_produtos')) return t('plan.err.featPacotes');
  if (msg.includes('plan_feature_required:nfe')) return t('plan.err.featNfe');
  if (msg.includes('plan_feature_required')) return t('plan.err.featGeneric');
  return null;
}
