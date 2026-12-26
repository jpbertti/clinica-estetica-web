import { useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { resolvePageTitle } from './pageTitles';
import { textosCompletos, useI18n } from '@/i18n';
import { rotaLeve } from '@/i18n/rotasLeves';
import { LembreLoader } from '@/components/common/LembreLoader';
import { FaixaSemConexao } from '@/components/common/FaixaSemConexao';
import { LimiteDaPagina } from '@/components/common/LimiteDaPagina';
import { RestaurarRolagem } from './RestaurarRolagem';

/** Atualiza o título da aba ("Lembrê - <página>") a cada navegação. */
function TitleManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = resolvePageTitle(pathname);
  }, [pathname]);
  return null;
}

/** Leva o erro de rede para o LimiteDaPagina (com "Tentar de novo"). */
function Falha({ erro }: { erro: unknown }): never {
  throw erro instanceof Error ? erro : new Error('Não foi possível baixar os textos do app.');
}

/**
 * Fora das telas leves, espera o resto do pt-BR antes de desenhar a rota, para
 * nenhuma tela abrir com texto faltando (auditoria 12/12, 10.25).
 */
function TextosDaRota({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const leve = rotaLeve(pathname);
  const completos = useI18n((s) => s.completos);
  const [erro, setErro] = useState<unknown>(null);

  useEffect(() => {
    if (leve || completos) return;
    let vivo = true;
    textosCompletos().catch((e: unknown) => {
      if (vivo) setErro(e);
    });
    return () => {
      vivo = false;
    };
  }, [leve, completos]);

  if (leve || completos) return <>{children}</>;
  if (erro) return <Falha erro={erro} />;
  return <LembreLoader />;
}

/** Layout raiz: injeta o gerenciador de título acima de todas as rotas. */
export function RootLayout() {
  return (
    <>
      <TitleManager />
      <RestaurarRolagem />
      <FaixaSemConexao />
      <LimiteDaPagina>
        <TextosDaRota>
          <Outlet />
        </TextosDaRota>
      </LimiteDaPagina>
    </>
  );
}
