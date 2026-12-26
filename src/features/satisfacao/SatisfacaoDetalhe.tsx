// Detalhe do cartão "Satisfação" do painel (12.5): "Para retornar", a
// distribuição das notas do período e o índice por profissional. Usa as
// listas em cartão único do resto do painel.
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { satisfacaoRepo } from '@/repositories/satisfacao';
import { Secao } from '@/features/relatorios/RelatorioUI';
import { useI18n, useT } from '@/i18n';
import { ParaRetornar } from './ParaRetornar';
import { pctNota, resumoDasNotas, textoIndice, textoMedia, type LinhaSatisfacao } from './satisfacao';

const SEM_LINHAS: LinhaSatisfacao[] = [];

export function SatisfacaoDetalhe({
  clinicaId,
  notas,
  inicio,
  fim,
}: {
  clinicaId: string;
  notas: number[];
  inicio: Date;
  fim: Date;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const resumo = resumoDasNotas(notas);
  const { data: porProfissional = SEM_LINHAS } = useQuery({
    ...DE_APOIO,
    queryKey: ['satisfacao', 'resumo', clinicaId, inicio.toISOString(), fim.toISOString()],
    queryFn: () => satisfacaoRepo.resumo(clinicaId, inicio, fim),
  });

  return (
    <>
      <ParaRetornar clinicaId={clinicaId} />

      {resumo.total > 0 && (
        <Secao eyebrow={t('satisfacao.dist.eyebrow')} titulo={t('satisfacao.dist.titulo')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {[5, 4, 3, 2, 1].map((nota) => {
              const n = resumo.notas[nota - 1];
              return (
                <li key={nota} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-base font-semibold text-primary">
                    {nota === 1 ? t('satisfacao.dist.estrelaUm') : t('satisfacao.dist.estrelasN', { n: nota })}
                  </span>
                  <span className="num text-base text-ink">
                    {t('satisfacao.dist.qtd', { n, pct: pctNota(n, resumo.total) })}
                  </span>
                </li>
              );
            })}
          </ul>
        </Secao>
      )}

      {porProfissional.length > 0 && (
        <Secao eyebrow={t('satisfacao.prof.eyebrow')} titulo={t('satisfacao.prof.titulo')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {porProfissional.map((p) => (
              <li key={p.profissionalId} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-bold leading-snug text-primary">
                    {p.profissionalNome ?? t('comum.profissional')}
                  </p>
                  <p className="num text-sm text-ink-muted">
                    {p.total === 1
                      ? t('satisfacao.prof.avaliacaoUm', { media: textoMedia(p.media, lang) })
                      : t('satisfacao.prof.avaliacoesN', { media: textoMedia(p.media, lang), n: p.total })}
                  </p>
                </div>
                <span className="num shrink-0 text-base font-semibold text-ink">{textoIndice(p.indice)}</span>
              </li>
            ))}
          </ul>
        </Secao>
      )}
    </>
  );
}
