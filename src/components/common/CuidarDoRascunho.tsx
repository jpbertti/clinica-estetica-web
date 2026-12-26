import { useContext } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import type { Rascunho } from '@/hooks/useRascunho';
import { useT } from '@/i18n';

/**
 * No topo de um formulário longo, junto do `useRascunho`: avisa que o texto foi
 * recuperado e pergunta "Sair sem salvar?" ao trocar de tela (T-29).
 */
export function CuidarDoRascunho({ rascunho }: { rascunho: Rascunho }) {
  const t = useT();
  // `useBlocker` só existe no roteador de dados; fora dele (testes) não trava.
  const temRoteador = !!useContext(UNSAFE_DataRouterContext);
  return (
    <>
      {rascunho.recuperado && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft-gold p-4 print:hidden">
          <p className="text-sm text-ink">{t('rascunho.recuperado')}</p>
          <Button variant="outline" size="sm" onClick={rascunho.descartar}>{t('rascunho.descartar')}</Button>
        </div>
      )}
      {temRoteador && <PerguntarAntesDeSair rascunho={rascunho} />}
    </>
  );
}

function PerguntarAntesDeSair({ rascunho }: { rascunho: Rascunho }) {
  const t = useT();
  const saida = useBlocker(
    ({ currentLocation, nextLocation }) =>
      rascunho.sujo &&
      !rascunho.podeSair() &&
      currentLocation.pathname !== nextLocation.pathname &&
      !nextLocation.pathname.startsWith('/login'),
  );
  return (
    <ConfirmDialog
      open={saida.state === 'blocked'}
      variant="danger"
      title={t('rascunho.sairTitulo')}
      message={t('rascunho.sairTexto')}
      confirmLabel={t('rascunho.sair')}
      cancelLabel={t('rascunho.continuar')}
      onConfirm={() => {
        rascunho.concluir();
        saida.proceed?.();
      }}
      onCancel={() => saida.reset?.()}
    />
  );
}
