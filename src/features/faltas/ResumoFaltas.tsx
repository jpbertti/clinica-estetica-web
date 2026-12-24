// Linha de faltas no topo da ficha (13.2): "2 faltas · 1 cancelamento fora do
// prazo" e os selos de taxa pendente, sinal e bloqueio. Some quando não há nada.
import { Badge } from '@/components/ui/Badge';
import { useSituacaoFaltas } from './useSituacaoFaltas';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { pedacosResumo, temAlgoParaMostrar } from './faltas';

export function ResumoFaltas({ clinicaId, clienteId, onAbrir }: { clinicaId: string | null; clienteId: string; onAbrir: () => void }) {
  const t = useT();
  const { data: s } = useSituacaoFaltas(clinicaId, clienteId);
  if (!s || !temAlgoParaMostrar(s)) return null;
  const texto = pedacosResumo(s)
    .map((p) => t(p.chave, { n: p.n }))
    .join(' · ');

  return (
    <button
      type="button"
      onClick={onAbrir}
      className="mt-1 flex flex-wrap items-center gap-2 text-left text-sm text-ink-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
    >
      {texto && <span className="num">{texto}</span>}
      {s.taxaPendente > 0 && <Badge tone="warning">{t('faltas.taxaPendenteValor', { valor: moeda(s.taxaPendente) })}</Badge>}
      {s.bloqueada ? (
        <Badge tone="error">{t('faltas.seloBloqueada')}</Badge>
      ) : (
        s.exigeSinal && <Badge tone="info">{t('faltas.seloSinal')}</Badge>
      )}
    </button>
  );
}
