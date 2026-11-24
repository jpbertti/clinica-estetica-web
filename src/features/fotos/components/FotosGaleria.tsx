import { Images } from 'lucide-react';
import type { FotoArquivoModel } from '@/types/models';

function Coluna({ titulo, fotos }: { titulo: string; fotos: FotoArquivoModel[] }) {
  return (
    <div className="flex-1">
      <p className="mb-2 text-xs font-semibold text-ink-muted">{titulo}</p>
      {fotos.length === 0 ? (
        <div className="flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-divider text-ink-muted">
          <Images className="h-6 w-6" />
          <span className="mt-1 text-xs">Sem fotos</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {fotos.map((f) => (
            <figure key={f.id} className="overflow-hidden rounded-xl bg-soft-green">
              {f.url ? (
                <a href={f.url} target="_blank" rel="noreferrer">
                  <img loading="lazy" decoding="async" src={f.url} alt={f.legenda ?? titulo} className="aspect-square w-full object-cover" />
                </a>
              ) : (
                <div className="flex aspect-square w-full items-center justify-center text-primary">
                  <Images className="h-6 w-6" />
                </div>
              )}
              {f.legenda && <figcaption className="px-2 py-1 text-xs text-ink-muted">{f.legenda}</figcaption>}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

/** Comparação read-only antes/depois (usada pelo cliente e nas visualizações). */
export function FotosGaleria({ arquivos }: { arquivos: FotoArquivoModel[] }) {
  const antes = arquivos.filter((a) => a.momento === 'antes');
  const depois = arquivos.filter((a) => a.momento === 'depois');
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <Coluna titulo="Antes" fotos={antes} />
      <Coluna titulo="Depois" fotos={depois} />
    </div>
  );
}
