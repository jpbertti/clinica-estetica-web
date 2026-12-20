import { captureError } from '@/lib/monitoring';
import { temSessaoSalva } from '@/lib/expiracaoSessao';

/** Rede travada ou sessão pendurada não podem prender o app esperando. */
const LIMITE_MS = 8000;

let inicio: Promise<void> | null = null;

/**
 * Lê a sessão salva (e a clínica que a cliente escolheu), uma vez só.
 *
 * O cliente Supabase vem junto, por import(): na landing isso fica para depois
 * que a página carrega; nas outras telas o main.tsx espera antes de desenhar,
 * como sempre (auditoria 12/12, 10.26). Nunca rejeita: falha vai para o
 * captureError e o guard de rota manda para o login.
 */
export function iniciarSessao(): Promise<void> {
  inicio ??= Promise.race([
    (async () => {
      try {
        const { useAuth } = await import('@/stores/auth');
        await useAuth.getState().initialize();
      } catch (e) {
        captureError(e, { onde: 'init.auth' });
        return;
      }
      // Em modo multi-clínica a config depende da clínica ativa: os shells a
      // carregam. Aqui só volta a seleção que a cliente deixou salva.
      try {
        const { useClinicSelection } = await import('@/stores/clinicSelection');
        await useClinicSelection.getState().restoreFromStorage();
      } catch (e) {
        captureError(e, { onde: 'init.restaurarClinica' });
      }
    })(),
    new Promise<void>((ok) => setTimeout(ok, LIMITE_MS)),
  ]);
  return inicio;
}

/**
 * Na landing a sessão não é necessária para desenhar: é lida com folga depois
 * do load (num app de página única o load vem antes das imagens da landing),
 * para o Supabase não disputar a rede com a primeira tela. Se a pessoa for
 * para o login antes disso, o guard de rota pede a sessão na hora.
 */
export function iniciarSessaoDepois(atrasoMs = 3000): void {
  const agendar = () => setTimeout(() => void iniciarSessao(), atrasoMs);
  if (document.readyState === 'complete') agendar();
  else window.addEventListener('load', agendar, { once: true });
}

/**
 * Telas que desenham sem esperar a sessão: só a landing, e só para quem não
 * tem login salvo. Com login, a raiz espera a sessão e o guard leva para a
 * área da pessoa.
 */
export function rotaSemSessao(pathname: string): boolean {
  return (pathname === '/' || pathname === '') && !temSessaoSalva();
}
