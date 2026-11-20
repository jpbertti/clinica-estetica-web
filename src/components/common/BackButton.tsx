import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';

/**
 * Seta de "Voltar" padrão do app (todas as áreas). Área de toque de 40px;
 * o -ml-2 alinha o desenho da seta com a margem da tela.
 * Por padrão volta uma página (`navigate(-1)`); passe `to` ou `onClick` para um destino fixo.
 * Normalmente não é usada solta: use `<PageHeader back … />`.
 */
export function BackButton({
  onClick,
  to,
  className,
  'aria-label': ariaLabel = 'Voltar',
}: {
  onClick?: () => void;
  to?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={onClick ?? (() => (to ? navigate(to) : navigate(-1)))}
      className={cn(
        'icon-btn press -ml-2',
        className,
      )}
      aria-label={ariaLabel}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}
