import { useCallback, useMemo } from 'react';
import { Guia, type PassoGuia } from '@/components/common/Guia';
import { guiaKey } from '@/lib/guia';

// No celular, Serviços, Profissionais e Configurações ficam dentro do "Mais".
const PASSOS_CELULAR: PassoGuia[] = [
  { id: 'painel', alvos: ['/admin'] },
  { id: 'agenda', alvos: ['/admin/agendamentos'] },
  { id: 'clientes', alvos: ['/admin/clientes'] },
  { id: 'caixa', alvos: ['/admin/caixa'] },
  { id: 'mais', alvos: ['mais'] },
  { id: 'fim', alvos: [] },
];

const PASSOS_COMPUTADOR: PassoGuia[] = [
  { id: 'painel', alvos: ['/admin'] },
  { id: 'agenda', alvos: ['/admin/agendamentos'] },
  { id: 'clientes', alvos: ['/admin/clientes'] },
  { id: 'caixa', alvos: ['/admin/caixa'] },
  { id: 'servicos', alvos: ['/admin/servicos'] },
  { id: 'profissionais', alvos: ['/admin/profissionais'] },
  { id: 'configuracoes', alvos: ['/admin/configuracoes'] },
  { id: 'fim', alvos: [] },
];

/**
 * Guia do painel (primeiro acesso da dona da clínica): um item do menu por vez.
 * Lembra no aparelho se foi visto até o fim ou pulado.
 */
export function GuiaPainel({ userId, onFim }: { userId: string; onFim: () => void }) {
  const celular = useMemo(() => window.matchMedia('(max-width: 767px)').matches, []);
  const encerrar = useCallback(
    (como: 'feito' | 'pulado') => {
      try {
        window.localStorage.setItem(guiaKey(userId), como);
      } catch {
        /* sem armazenamento: só não lembra */
      }
      onFim();
    },
    [userId, onFim],
  );
  return <Guia passos={celular ? PASSOS_CELULAR : PASSOS_COMPUTADOR} prefixo="guia" onFim={encerrar} />;
}
