type ContainerSW = {
  controller: unknown;
  addEventListener: (tipo: 'controllerchange', fn: () => void) => void;
};

/**
 * Depois de um deploy, o service worker novo assume a aba: recarrega UMA vez
 * para ela usar os bundles novos (sem ficar presa em chunk velho).
 *
 * Na primeira visita a página ainda não tem service worker; o primeiro assume
 * (clients.claim) e também dispara o controllerchange. Esse não recarrega: a
 * página já está com os bundles certos, e recarregar fazia a landing abrir duas vezes.
 */
export function recarregarQuandoTrocarSW(sw: ContainerSW, recarregar: () => void = () => window.location.reload()) {
  let tinhaControle = !!sw.controller;
  let recarregando = false;
  sw.addEventListener('controllerchange', () => {
    if (!tinhaControle) {
      tinhaControle = true;
      return;
    }
    if (recarregando) return;
    recarregando = true;
    recarregar();
  });
}
