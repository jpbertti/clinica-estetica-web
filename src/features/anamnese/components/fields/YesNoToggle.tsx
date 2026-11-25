import { cn } from '@/lib/cn';

interface Props {
  label: string;
  value: boolean | null | undefined;
  onChange: (v: boolean) => void;
  readOnly?: boolean;
}

/** Botão segmentado Sim/Não no padrão verde (sim) / dourado (não). */
export function YesNoToggle({ label, value, onChange, readOnly }: Props) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <Seg active={value === true} disabled={readOnly} tone="sim" onClick={() => onChange(true)}>
          Sim
        </Seg>
        <Seg active={value === false} disabled={readOnly} tone="nao" onClick={() => onChange(false)}>
          Não
        </Seg>
      </div>
    </div>
  );
}

function Seg({
  active,
  disabled,
  tone,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  tone: 'sim' | 'nao';
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-w-[72px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
        active && tone === 'sim' && 'border-primary bg-primary text-white',
        active && tone === 'nao' && 'border-accent bg-accent text-white',
        !active && 'border-divider bg-bg-card text-ink-muted hover:bg-bg'
      )}
    >
      {children}
    </button>
  );
}
