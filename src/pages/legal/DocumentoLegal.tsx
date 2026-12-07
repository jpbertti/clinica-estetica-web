// Mostra um documento legal (termos para clínicas, DPA) no mesmo visual da
// política de privacidade.
import type { DocumentoLegal as Doc } from '@/features/legal/documentos';
import { PaginaDocumento } from '@/components/common/PaginaDocumento';
import { useT } from '@/i18n';

export function DocumentoLegal({ doc, rodape }: { doc: Doc; rodape?: React.ReactNode }) {
  const t = useT();
  return (
    <PaginaDocumento eyebrow={t('legal.eyebrow')} title={doc.titulo} voltarPara="/">
        <p className="mb-6 text-sm text-ink-muted">
          {t('legal.versionPrefix')}
          {doc.versao}
        </p>
        <article lang="pt-BR" className="space-y-6 text-base leading-relaxed text-ink">
          {doc.intro.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {doc.secoes.map((s) => (
            <section key={s.titulo}>
              <h2 className="mb-2 font-display text-lg font-bold text-primary">{s.titulo}</h2>
              <div className="space-y-2">
                {s.blocos.map((b, i) =>
                  typeof b === 'string' ? (
                    <p key={i}>{b}</p>
                  ) : (
                    <ul key={i} className="list-disc space-y-1 pl-5">
                      {b.lista.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ),
                )}
              </div>
            </section>
          ))}
          {rodape && <p className="text-sm text-ink-muted">{rodape}</p>}
        </article>
      </PaginaDocumento>
  );
}
