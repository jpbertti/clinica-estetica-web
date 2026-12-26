import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import type { ProfileModel, ServiceModel } from '@/types/models';
import { useEvento } from '@/hooks/useEvento';
import { useT } from '@/i18n';

/** State com que a lista de espera, os aniversariantes e os retornos abrem o Novo agendamento. */
interface EstadoClienteEscolhida {
  waitlist?: { esperaId?: string; clienteId?: string; clienteNome?: string | null; servicoId?: string | null };
}

/**
 * Aplica, uma vez, a cliente e o serviço que vieram de outra tela.
 * Sem serviço (ou com um que não está mais na lista), a pessoa fica no passo do
 * serviço, com a cliente já marcada; com os dois, vai para o passo da cliente.
 */
export function useClienteEscolhida(p: {
  /** Os procedimentos já carregaram. */
  pronto: boolean;
  services: ServiceModel[];
  onService: (s: ServiceModel) => void;
  onClient: (c: ProfileModel) => void;
  onStep: (s: 'procedure' | 'client') => void;
}) {
  const t = useT();
  const escolhida = (useLocation().state as EstadoClienteEscolhida | null)?.waitlist;
  const aplicada = useRef(false);
  const aplicar = useEvento(() => {
    if (!escolhida || aplicada.current || !p.pronto) return;
    aplicada.current = true;
    const servico = escolhida.servicoId ? p.services.find((s) => s.id === escolhida.servicoId) : undefined;
    if (servico) p.onService(servico);
    if (!escolhida.clienteId) return;
    p.onClient({
      id: escolhida.clienteId,
      nomeCompleto: escolhida.clienteNome ?? t('comum.cliente'),
      email: '',
      tipo: 'cliente',
    });
    if (servico) p.onStep('client');
  });
  useEffect(() => aplicar(), [p.pronto, aplicar]);
  /** O pedido da lista de espera que este agendamento atende; trocou a cliente, não atende nenhum. */
  return (clienteId: string) => (escolhida?.clienteId === clienteId ? escolhida.esperaId : undefined);
}
