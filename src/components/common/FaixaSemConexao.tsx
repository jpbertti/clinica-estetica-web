import { WifiOff } from 'lucide-react';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';

/** Faixa no topo de qualquer tela enquanto o aparelho está sem internet (T-19). */
export function FaixaSemConexao() {
  const t = useT();
  const online = useOnline();
  return (
    <div role="status">
      {!online && (
        <p className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-center text-sm font-medium text-white">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
          {t('erro.faixaSemConexao')}
        </p>
      )}
    </div>
  );
}
