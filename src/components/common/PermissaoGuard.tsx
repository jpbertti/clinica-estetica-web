import { Navigate } from 'react-router-dom';
import { useAuth } from '@/stores/auth';

/**
 * Protege uma rota do profissional por permissão. Admin/super passam sempre.
 * As permissões já estão carregadas quando `ready` é true (initialize → refreshClinicas
 * → refreshPermissoes). Sem a permissão, volta ao Início.
 */
export function PermissaoGuard({ perm, children }: { perm: string; children: React.ReactNode }) {
  const ready = useAuth((s) => s.ready);
  const hasPermissao = useAuth((s) => s.hasPermissao);
  if (!ready) return null;
  return hasPermissao(perm) ? <>{children}</> : <Navigate to="/profissional/inicio" replace />;
}
