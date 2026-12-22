import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const CHAVE = 'lembre:rolagem';
/** Por quanto tempo, ao voltar, insiste em chegar à posição (a tela carrega aos poucos). */
const TEMPO_MAXIMO = 3000;

function lerSalvas(): Record<string, number> {
  try {
    const bruto = sessionStorage.getItem(CHAVE);
    return bruto ? (JSON.parse(bruto) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * Rolagem entre telas: ao voltar (ou avançar) pelo histórico, a tela volta para onde
 * estava; ao abrir uma tela nova, começa do topo. Trocar só a busca (`?aba=`) na mesma
 * tela não mexe na rolagem.
 *
 * O navegador sozinho não dá conta: ao voltar, a tela ainda está carregando (rota
 * preguiçosa, dados chegando) e é curta demais, e a rolagem cai no topo. Aqui a posição
 * de cada entrada do histórico (`location.key`) fica guardada, e ao voltar a tela tenta
 * de novo a cada quadro até ter altura para chegar lá, por até 3 s, ou até a pessoa
 * tocar, rolar ou teclar.
 */
export function RestaurarRolagem() {
  const location = useLocation();
  const tipo = useNavigationType();
  const salvas = useRef<Record<string, number> | null>(null);
  const chaveAtual = useRef(location.key);
  const caminhoAnterior = useRef<string | null>(null);

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  }, []);

  // Guarda a posição da entrada atual a cada rolagem (no máximo uma vez por quadro).
  useEffect(() => {
    let quadro = 0;
    const guardar = () => {
      quadro = 0;
      const mapa = (salvas.current ??= lerSalvas());
      mapa[chaveAtual.current] = window.scrollY;
      try {
        sessionStorage.setItem(CHAVE, JSON.stringify(mapa));
      } catch {
        return; // sessionStorage cheio ou bloqueado: a posição fica só na memória.
      }
    };
    const aoRolar = () => {
      if (!quadro) quadro = requestAnimationFrame(guardar);
    };
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => {
      window.removeEventListener('scroll', aoRolar);
      if (quadro) cancelAnimationFrame(quadro);
    };
  }, []);

  useLayoutEffect(() => {
    chaveAtual.current = location.key;
    const mudouDeTela = caminhoAnterior.current !== null && caminhoAnterior.current !== location.pathname;
    const primeira = caminhoAnterior.current === null;
    caminhoAnterior.current = location.pathname;

    if (tipo === 'POP') {
      const alvo = (salvas.current ??= lerSalvas())[location.key];
      if (alvo === undefined) return;
      return irAte(alvo);
    }
    if (primeira || !mudouDeTela || location.hash) return;
    window.scrollTo(0, 0);
  }, [location.key, location.pathname, location.hash, tipo]);

  return null;
}

/** Rola até `y`, tentando a cada quadro enquanto a tela ainda não tem altura para isso. */
function irAte(y: number) {
  const inicio = performance.now();
  let quadro = 0;
  const parar = () => {
    if (quadro) cancelAnimationFrame(quadro);
    quadro = 0;
    for (const ev of EVENTOS_DA_PESSOA) window.removeEventListener(ev, parar);
  };
  const tentar = () => {
    quadro = 0;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, y);
    if (max >= y - 1 || performance.now() - inicio > TEMPO_MAXIMO) return parar();
    quadro = requestAnimationFrame(tentar);
  };
  for (const ev of EVENTOS_DA_PESSOA) window.addEventListener(ev, parar, { passive: true });
  tentar();
  return parar;
}

const EVENTOS_DA_PESSOA = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
