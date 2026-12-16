// Comparar antes e depois (item 11.3, PR C): duas fotos de qualquer data, lado a
// lado (no celular, uma em cima da outra), com a data de cada uma.
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { FotoSessaoModel } from '@/types/models';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { dataBR } from '@/utils/format';
import { useT } from '@/i18n';
import { alternarEscolha, fotosComparaveis, parEscolhido, type FotoComparavel } from '@/features/linhaTempo/linhaTempo';

export function CompararFotos({ sessoes, open, onClose }: { sessoes: FotoSessaoModel[]; open: boolean; onClose: () => void }) {
  const t = useT();
  const fotos = useMemo(() => fotosComparaveis(sessoes), [sessoes]);
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [comparando, setComparando] = useState(false);
  const par = comparando ? parEscolhido(fotos, escolhidas) : null;

  const fechar = () => {
    setEscolhidas([]);
    setComparando(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={fechar}
      size="xl"
      title={t('foto.compararTitulo')}
      subtitle={par ? undefined : t('foto.compararAjuda')}
      footer={
        <div className="flex justify-end gap-2">
          {par ? (
            <Button variant="outline" onClick={() => setComparando(false)}>
              {t('foto.compararTrocar')}
            </Button>
          ) : (
            <Button disabled={escolhidas.length !== 2} onClick={() => setComparando(true)}>
              {t('foto.comparar')}
            </Button>
          )}
        </div>
      }
    >
      {par ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {par.map((f) => (
            <figure key={f.id} className="min-w-0">
              <img src={f.url} alt={rotulo(t, f)} loading="lazy" decoding="async" className="w-full rounded-xl bg-bg object-contain" />
              <figcaption className="mt-2 text-sm">
                <p className="font-semibold text-ink">{rotulo(t, f)}</p>
                <p className="truncate text-ink-muted">{[f.sessaoTitulo, f.regiao, f.legenda].filter(Boolean).join(' · ')}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {fotos.map((f) => {
            const n = escolhidas.indexOf(f.id);
            return (
              <li key={f.id}>
                <button
                  type="button"
                  aria-pressed={n >= 0}
                  aria-label={rotulo(t, f)}
                  onClick={() => setEscolhidas((e) => alternarEscolha(e, f.id))}
                  className={cn(
                    'relative block w-full overflow-hidden rounded-xl ring-offset-2 transition',
                    n >= 0 ? 'ring-2 ring-primary' : 'hover:opacity-90',
                  )}
                >
                  <img src={f.url} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                  {n >= 0 && (
                    <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white">
                      <Check className="h-4 w-4" aria-hidden />
                    </span>
                  )}
                </button>
                <p className="mt-1 truncate text-xs text-ink-muted">{rotulo(t, f)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

/** "Antes · 01/09/2026" */
const rotulo = (t: (k: string) => string, f: FotoComparavel) =>
  [t(f.momento === 'antes' ? 'foto.before' : 'foto.after'), f.data ? dataBR(f.data) : null].filter(Boolean).join(' · ');
