// Evolução em modo leitura (fechada, de outra profissional ou na lista).
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useT } from '@/i18n';
import { dose, validadeVencida, type Evolucao } from './evolucao';
import { MapaAplicacao } from './MapaAplicacao';

/** Evolução fechada (ou de outra profissional): só leitura. */
export function LeituraEvolucao({ evolucao, semParametros }: { evolucao: Evolucao; semParametros?: boolean }) {
  const t = useT();
  const parametros = semParametros ? [] : evolucao.parametros;
  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <Campo titulo={t('evolucao.procedimento')}>{evolucao.procedimento}</Campo>
        {evolucao.areas.length > 0 && <Campo titulo={t('evolucao.areas')}>{evolucao.areas.join(', ')}</Campo>}
        {evolucao.produtos.length > 0 && (
          <Campo titulo={t('evolucao.produtos')}>
            <ul className="space-y-1">
              {evolucao.produtos.map((p, i) => (
                <li key={i}>
                  <span className="font-semibold">{p.produto}</span>
                  {[p.lote && `${t('evolucao.lote')} ${p.lote}`, p.validade && `${t('evolucao.validade')} ${p.validade.split('-').reverse().join('/')}`, dose(p)]
                    .filter(Boolean)
                    .map((x) => ` · ${x}`)
                    .join('')}
                  {validadeVencida(p.validade, evolucao.dataAtendimento) && (
                    <span className="ml-2 inline-flex items-center gap-1 text-status-error">
                      <AlertTriangle className="h-3.5 w-3.5" /> {t('evolucao.vencido')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Campo>
        )}
        {parametros.length > 0 && (
          <Campo titulo={t('evolucao.parametros')}>
            <ul className="space-y-1">
              {parametros.map((x, i) => (
                <li key={i}>{x.nome}: {x.valor}</li>
              ))}
            </ul>
          </Campo>
        )}
        <Campo titulo={t('evolucao.intercorrencias')}>{evolucao.intercorrencias || t('evolucao.nenhuma')}</Campo>
        {evolucao.orientacoes && <Campo titulo={t('evolucao.orientacoes')}>{evolucao.orientacoes}</Campo>}
      </Card>
      {evolucao.mapa.length > 0 && <MapaAplicacao mapa={evolucao.mapa} />}
    </div>
  );
}

function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  if (children == null || children === '') return null;
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink-muted">{titulo}</h3>
      <div className="mt-1 whitespace-pre-line text-sm text-ink">{children}</div>
    </div>
  );
}

