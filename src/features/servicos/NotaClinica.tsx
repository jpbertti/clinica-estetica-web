// Nota da clínica no topo da página dela. Os números são os mesmos da lista de
// clínicas (média e total de todas as avaliações). Tocar abre a aba de avaliações.
import { ChevronRight, Star } from 'lucide-react';
import { useI18n, useT } from '@/i18n';
import { formatarNota } from '@/utils/clinicasLista';

/** Média e total das avaliações, como vêm de `clinicasRepo.vitrine()`. */
export type ResumoNota = { nota: number | null; avaliacoes: number };

export function NotaClinica({ resumo, onAbrir }: { resumo: ResumoNota | null; onAbrir: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!resumo || resumo.nota == null || resumo.avaliacoes === 0) return null;
  const nota = formatarNota(resumo.nota, lang);
  const total =
    resumo.avaliacoes === 1
      ? t('listaClinicas.avaliacaoUma')
      : t('listaClinicas.avaliacoesVarias', { n: resumo.avaliacoes });
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={t('listaClinicas.notaLeitor', { nota, total })}
      className="press -mx-1 mt-2 flex min-h-11 items-center gap-1.5 rounded-xl px-1 text-sm"
    >
      <Star className="h-4 w-4 fill-current text-accent-bright" aria-hidden />
      <span className="num font-bold text-ink">{nota}</span>
      <span className="text-ink-muted">({total})</span>
      <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden />
    </button>
  );
}
