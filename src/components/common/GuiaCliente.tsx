import { Guia, type PassoGuia } from './Guia';

// Os mesmos alvos no celular (barra de baixo) e no computador (menu lateral).
const PASSOS: PassoGuia[] = [
  { id: 'inicio', alvos: [] },
  { id: 'clinicas', alvos: ['/clinicas'] },
  { id: 'agenda', alvos: ['/agenda'] },
  { id: 'sino', alvos: ['sino'] },
  { id: 'perfil', alvos: ['/perfil'] },
  { id: 'fim', alvos: [] },
];

/** Tour guiado da cliente, aberto por "Tour guiado" em Ajuda e suporte. */
export function GuiaCliente({ onFim }: { onFim: () => void }) {
  return <Guia passos={PASSOS} prefixo="guiaCliente" onFim={onFim} />;
}
