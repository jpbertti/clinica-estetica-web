import { iconeSistema } from '@/components/icons/IconeSistema';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const Excluir = iconeSistema('excluir');

/**
 * "Remover foto": aparece ao lado de "Trocar foto" em toda tela que deixa
 * anexar uma foto (guarda em theme/remover-foto.test.ts). Tirar a foto é só
 * na tela; o formulário grava sem a imagem ao salvar (o perfil grava na hora).
 */
export function RemoverFoto({
  onClick,
  rotulo,
  disabled,
  className,
}: {
  onClick: () => void;
  /** Texto do botão (padrão "Remover foto"). */
  rotulo?: string;
  disabled?: boolean;
  className?: string;
}) {
  const t = useT();
  const texto = rotulo ?? t('formulario.removePhoto');
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex min-h-10 items-center gap-2 text-base font-semibold text-status-error underline-offset-4 hover:underline disabled:opacity-50',
        className,
      )}
    >
      <Excluir className="h-4 w-4" aria-hidden />
      {texto}
    </button>
  );
}
