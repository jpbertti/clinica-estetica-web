import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { resolvePageTitle } from './pageTitles';

/** Atualiza o título da aba ("Vellora - <página>") a cada navegação. */
function TitleManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = resolvePageTitle(pathname);
  }, [pathname]);
  return null;
}

/** Layout raiz: injeta o gerenciador de título acima de todas as rotas. */
export function RootLayout() {
  return (
    <>
      <TitleManager />
      <Outlet />
    </>
  );
}
