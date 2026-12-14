/**
 * Telas leves: abrem só com o `ptBRInicial` (translations.ts), sem esperar o
 * `pt-BR-resto.ts`. As outras rotas esperam o resto antes de desenhar (ver
 * `TextosDaRota` em src/routes/RootLayout.tsx). O teste `primeiraCarga.test.ts`
 * confere que toda chave usada por estas telas está no `ptBRInicial`.
 */
export const ROTAS_LEVES = [
  '/',
  '/login',
  '/cadastro',
  '/cadastro-clinica',
  '/esqueci-senha',
  '/redefinir-senha',
  '/verificar-codigo',
  '/privacidade',
  '/termos',
  '/termos-clinica',
  '/dpa',
  '/status',
] as const;

export function rotaLeve(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  return (ROTAS_LEVES as readonly string[]).includes(p);
}
