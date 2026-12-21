// As orientações como a cliente lê (14.4): título, de quem e quando, o texto
// (linhas com "-" viram lista) e a lista "Para usar em casa". Usada na área da
// cliente, na página do atendimento e na prévia do modelo.
import { useT } from '@/i18n';
import { blocosDoTexto, type ProdutoCasa } from './orientacoes';

export function LeituraOrientacao({
  titulo,
  meta,
  texto,
  produtos,
  como = 'h2',
}: {
  titulo: string;
  /** Linha de baixo do título (clínica, data, profissional). */
  meta?: string | null;
  texto: string;
  produtos: ProdutoCasa[];
  como?: 'h1' | 'h2' | 'h3';
}) {
  const t = useT();
  const Titulo = como;
  return (
    <article className="flex flex-col gap-4">
      <header>
        <Titulo className="font-display text-2xl font-bold text-primary">{titulo}</Titulo>
        {meta && <p className="mt-1 text-sm text-ink-muted">{meta}</p>}
      </header>

      <div className="flex flex-col gap-3 leading-relaxed text-ink">
        {blocosDoTexto(texto).map((b, i) =>
          b.tipo === 'lista' ? (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {b.itens.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={i} className="whitespace-pre-line break-words">
              {b.texto}
            </p>
          ),
        )}
      </div>

      {produtos.length > 0 && (
        <section aria-label={t('orientacoes.paraCasa')}>
          <h3 className="mb-2 font-semibold text-ink">{t('orientacoes.paraCasa')}</h3>
          <ul className="divide-y divide-divider overflow-hidden rounded-xl bg-bg">
            {produtos.map((p, i) => (
              <li key={i} className="px-4 py-3">
                <span className="block font-semibold text-ink">{p.nome}</span>
                {p.uso && <span className="block text-sm text-ink-muted">{p.uso}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
