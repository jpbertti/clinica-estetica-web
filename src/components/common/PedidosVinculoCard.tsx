import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import toast from 'react-hot-toast';
import { clientsRepo, type PedidoVinculo } from '@/repositories/clients';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export const PEDIDOS_VINCULO_KEY = ['cliente', 'pedidos-vinculo'] as const;

/**
 * Pedidos de clínicas que querem a pessoa como cliente (Fase 1, item 1.1).
 * A clínica só vê o contato e agenda depois do "Aceitar". Sem pedidos, não mostra nada.
 * `pedidoId` limita a um pedido (usado no detalhe do aviso). `semTitulo`: a página
 * própria (/pedidos-clinicas) já mostra o título.
 */
export function PedidosVinculoCard({ pedidoId, semTitulo }: { pedidoId?: string; semTitulo?: boolean }) {
  const t = useT();
  const { data = [] } = useQuery({
    ...DE_APOIO,
    queryKey: PEDIDOS_VINCULO_KEY,
    queryFn: () => clientsRepo.meusPedidosVinculo(),
    staleTime: 60_000,
  });
  const pedidos = pedidoId ? data.filter((p) => p.id === pedidoId) : data;
  if (pedidos.length === 0) return null;

  return (
    <section aria-labelledby="pedidos-vinculo-titulo">
      {!pedidoId && !semTitulo && (
        <p id="pedidos-vinculo-titulo" className="eyebrow mb-2">
          {t('pedidosVinculo.title')}
        </p>
      )}
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        {pedidos.map((p) => (
          <Pedido key={p.id} pedido={p} />
        ))}
      </ul>
    </section>
  );
}

function Pedido({ pedido }: { pedido: PedidoVinculo }) {
  const t = useT();
  const qc = useQueryClient();
  const [respondendo, setRespondendo] = useState<'aceitar' | 'recusar' | null>(null);

  const responder = async (aceitar: boolean) => {
    setRespondendo(aceitar ? 'aceitar' : 'recusar');
    try {
      await clientsRepo.responderPedidoVinculo(pedido.id, aceitar);
      toast.success(aceitar ? t('pedidosVinculo.accepted', { clinica: pedido.clinicaNome }) : t('pedidosVinculo.declined'));
      await qc.invalidateQueries({ queryKey: PEDIDOS_VINCULO_KEY });
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setRespondendo(null);
    }
  };

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar src={pedido.clinicaLogo} name={pedido.clinicaNome} size={48} />
        <p className="min-w-0 flex-1 text-base text-ink">{t('pedidosVinculo.text', { clinica: pedido.clinicaNome })}</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={respondendo === 'recusar'}
          disabled={respondendo !== null}
          onClick={() => responder(false)}
        >
          {t('pedidosVinculo.decline')}
        </Button>
        <Button
          type="button"
          size="sm"
          loading={respondendo === 'aceitar'}
          disabled={respondendo !== null}
          onClick={() => responder(true)}
        >
          {t('pedidosVinculo.accept')}
        </Button>
      </div>
    </li>
  );
}
