import { Images } from 'lucide-react';
import type { FotoArquivoModel } from '@/types/models';
import { useT } from '@/i18n';

function Coluna({ titulo, fotos }: { titulo: string; fotos: FotoArquivoModel[] }) {
  const t = useT();
  return (
    <div className="min-w-0 flex-1 rounded-2xl bg-bg-card p-4 shadow-card">
      <p className="mb-3">
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{titulo}</span>
      </p>
      {fotos.length === 0 ? (
        <div className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-xl bg-bg text-ink-muted">
          <Images className="h-6 w-6" aria-hidden />
          <span className="text-sm">{t('appCliente.fotoView.noPhotos')}</span>
        </div>
      ) : (
        <div className="space-y-3">
          {fotos.map((f) => (
            <figure key={f.id}>
              {f.url ? (
                <a href={f.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
                  <img
                    loading="lazy"
                    decoding="async"
                    src={f.url}
                    alt={f.legenda ?? titulo}
                    className="aspect-[4/5] w-full object-cover"
                  />
                </a>
              ) : (
                <div className="flex aspect-[4/5] w-full items-center justify-center rounded-xl bg-bg text-ink-muted">
                  <Images className="h-6 w-6" aria-hidden />
                </div>
              )}
              {f.legenda && <figcaption className="mt-2 text-sm text-ink-muted">{f.legenda}</figcaption>}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

/** Comparação somente leitura de antes e depois (tela da cliente). */
export function FotosGaleria({ arquivos }: { arquivos: FotoArquivoModel[] }) {
  const t = useT();
  const antes = arquivos.filter((a) => a.momento === 'antes');
  const depois = arquivos.filter((a) => a.momento === 'depois');
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4">
      <Coluna titulo={t('appCliente.fotoView.before')} fotos={antes} />
      <Coluna titulo={t('appCliente.fotoView.after')} fotos={depois} />
    </div>
  );
}
