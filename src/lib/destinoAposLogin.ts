import { useAuth } from '@/stores/auth';

/**
 * Para onde ir depois de entrar, pelo papel e pelos vínculos da pessoa.
 * Se `perfis.tipo` ainda for 'cliente' mas há vínculo em `profissional_clinicas`,
 * trata como admin/profissional para não travar fora da área certa.
 * Cliente volta para a tela de onde veio (`from`), senão a lista de clínicas.
 */
export function destinoAposLogin(from?: string): string {
  const st = useAuth.getState();
  const acessos = st.clinicasAcessiveis;
  const escolher = acessos.length > 1 && !st.clinicaAtivaId;
  if (st.isSuperAdmin()) return '/super/clinicas';
  if (st.isAdmin() || acessos.some((a) => a.papel === 'admin')) {
    return escolher ? '/escolher-clinica' : '/admin';
  }
  if (st.isProfissional() || acessos.length > 0) {
    return escolher ? '/escolher-clinica' : '/profissional/agenda';
  }
  return from ?? '/clinicas';
}
