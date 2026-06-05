import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { COLOR_PRIMARY } from '@/theme/tokens';

/**
 * Seta de "Voltar" padrão da área do usuário (cliente).
 * Botão circular com ícone ArrowLeft. Por padrão volta uma página
 * (`navigate(-1)`); passe `onClick` para um destino específico.
 */
export function BackButton({
  onClick,
  className,
  'aria-label': ariaLabel = 'Voltar',
}: {
  onClick?: () => void;
  className?: string;
  'aria-label'?: string;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={onClick ?? (() => navigate(-1))}
      className={cn('rounded-full p-1.5 transition hover:bg-black/5', className)}
      aria-label={ariaLabel}
    >
      <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
    </button>
  );
}
