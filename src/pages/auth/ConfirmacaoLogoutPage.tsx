import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSairDaConta } from '@/features/auth/useSairDaConta';

/**
 * Rota antiga de "sair" (/confirmacao-logout, /admin/... e /profissional/...).
 * Os menus agora abrem a confirmação direto; esta página só existe para links
 * salvos: abre o mesmo diálogo e, se a pessoa ficar, volta para onde estava.
 */
export default function ConfirmacaoLogoutPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const equipe = pathname.startsWith('/admin') || pathname.startsWith('/profissional');
  const sair = useSairDaConta(equipe ? 'equipe' : 'cliente');
  const aberto = useRef(false);

  useEffect(() => {
    if (aberto.current) return;
    aberto.current = true;
    void sair().then((saiu) => {
      if (saiu) return;
      if (window.history.length > 1) navigate(-1);
      else navigate(pathname.startsWith('/admin') ? '/admin/dashboard' : pathname.startsWith('/profissional') ? '/profissional' : '/', { replace: true });
    });
  }, [sair, navigate, pathname]);

  return null;
}
