import { useState } from 'react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { Modal } from '@/components/dialogs/Modal';
import { useT } from '@/i18n';
import { GradeBiblioteca } from './GradeBiblioteca';
import { IMAGENS_SERVICO, caminhoImagemServico } from './biblioteca';

const FotosAntesDepois = iconeSistema('antes-depois-fotos');
const VazioFotos = iconeSistema('vazio-fotos');

/**
 * "Escolher da biblioteca" no formulário de serviço e de pacote: abre a grade de
 * fotos prontas; a escolhida vira a foto (o formulário descarta o arquivo enviado).
 */
export function EscolherFotoBiblioteca({ atual, onEscolher }: { atual: string | null; onEscolher: (caminho: string) => void }) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex min-h-10 items-center gap-2 text-base font-semibold text-primary underline-offset-4 hover:underline"
      >
        <FotosAntesDepois className="h-4 w-4" aria-hidden />
        {t('biblioteca.abrir')}
      </button>
      <Modal open={aberto} onClose={() => setAberto(false)} title={t('biblioteca.titulo')} icon={<VazioFotos className="h-5 w-5" />} size="lg">
        <GradeBiblioteca
          tipo="foto"
          itens={IMAGENS_SERVICO}
          caminho={caminhoImagemServico}
          escolhido={atual}
          onEscolher={(c) => {
            onEscolher(c);
            setAberto(false);
          }}
        />
      </Modal>
    </>
  );
}
