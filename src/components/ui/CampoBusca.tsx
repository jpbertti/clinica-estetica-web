import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/cn';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'className' | 'children'> & {
  value: string;
  onChange: (valor: string) => void;
  label?: string;
  erro?: string;
  dica?: string;
  className?: string;
  /** O que vem à direita, dentro da mesma caixa (ex.: o botão Buscar). */
  children?: ReactNode;
};

/**
 * Campo de busca do app (DESIGN.md › Busca), no estilo da busca de clínicas:
 * caixa branca com sombra, cantos concêntricos, lupa e o campo de 44px. Ocupa a
 * largura toda do contêiner.
 */
export function CampoBusca({ value, onChange, label, erro, dica, className, children, id, placeholder, ...rest }: Props) {
  const reactId = useId();
  const campoId = id ?? reactId;
  const descId = erro ? `${campoId}-erro` : dica ? `${campoId}-dica` : undefined;
  return (
    <div className={cn('w-full', className)}>
      {label && (
        <label htmlFor={campoId} className="label">
          {label}
        </label>
      )}
      <div
        className={cn(
          'concentric flex items-center gap-2 bg-bg-card shadow-card transition-shadow [--p:0.375rem] [--r:1rem] focus-within:ring-[3px] focus-within:ring-primary/15 md:[--p:0.5rem]',
          erro && 'ring-2 ring-status-error/40',
        )}
      >
        <div className="input-shell h-11 w-auto min-w-0 flex-1 border-0 bg-transparent px-2 focus-within:ring-0">
          <Search aria-hidden />
          <input
            id={campoId}
            type="search"
            enterKeyHint="search"
            placeholder={placeholder}
            aria-label={label ? undefined : (rest['aria-label'] ?? placeholder)}
            aria-invalid={erro ? true : undefined}
            aria-describedby={descId}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="text-ellipsis placeholder:text-sm"
            {...rest}
          />
        </div>
        {children}
      </div>
      {erro ? (
        <p id={`${campoId}-erro`} className="mt-1 text-xs text-status-error">{erro}</p>
      ) : dica ? (
        <p id={`${campoId}-dica`} className="mt-1 text-xs text-ink-muted">{dica}</p>
      ) : null}
    </div>
  );
}
