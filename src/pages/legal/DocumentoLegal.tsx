// Mostra um documento legal (termos para clínicas, DPA) no mesmo visual da
// política de privacidade.
import { Link } from 'react-router-dom';
import { ChevronLeft, FileText } from 'lucide-react';
import type { DocumentoLegal as Doc } from '@/features/legal/documentos';
import { useT } from '@/i18n';

export function DocumentoLegal({ doc, rodape }: { doc: Doc; rodape?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-divider bg-bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link to="/" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" /> {t('common.voltar')}
          </Link>
          <span className="ml-auto inline-flex items-center gap-2 text-primary">
            <FileText className="h-5 w-5" />
            <h1 className="font-display text-lg font-bold">{doc.titulo}</h1>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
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
      </main>
    </div>
  );
}
