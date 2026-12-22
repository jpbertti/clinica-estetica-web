// Relatório de cupons (12.8): dos usos feitos no período, quem usou, quando,
// com qual cupom e quais serviços e pacotes mais saíram com cupom. O uso
// devolvido (agendamento cancelado ou cupom tirado) fica fora das contas e
// só aparece no total de devolvidos.
import type { UsoNoRelatorio } from '@/repositories/cuponsClinica';

export interface ItemComCupom {
  nome: string;
  tipo: 'servico' | 'pacote';
  usos: number;
  desconto: number;
}

export interface CupomNoRelatorio {
  codigo: string;
  usos: number;
  clientes: number;
  desconto: number;
}

export interface RelatorioCupons {
  usos: number;
  clientes: number;
  desconto: number;
  /** O que entrou depois do desconto. */
  vendido: number;
  devolvidos: number;
  maisAgendados: ItemComCupom[];
  porCupom: CupomNoRelatorio[];
  /** Usos ativos, do mais novo ao mais antigo. */
  quemUsou: UsoNoRelatorio[];
}

const centavos = (v: number) => Math.round(v * 100) / 100;

export function relatorioCupons(usos: UsoNoRelatorio[]): RelatorioCupons {
  const ativos = usos.filter((u) => !u.devolvidoEm);
  const itens = new Map<string, ItemComCupom>();
  const cupons = new Map<string, CupomNoRelatorio & { ids: Set<string> }>();
  let desconto = 0;
  let vendido = 0;

  for (const u of ativos) {
    desconto += u.desconto;
    vendido += u.valorOriginal - u.desconto;

    const tipo = u.pacoteContratadoId ? 'pacote' : 'servico';
    const chave = `${tipo}:${u.servicoNome}`;
    const item = itens.get(chave) ?? { nome: u.servicoNome, tipo, usos: 0, desconto: 0 };
    item.usos += 1;
    item.desconto += u.desconto;
    itens.set(chave, item);

    const c = cupons.get(u.codigo) ?? { codigo: u.codigo, usos: 0, clientes: 0, desconto: 0, ids: new Set<string>() };
    c.usos += 1;
    c.desconto += u.desconto;
    c.ids.add(u.clienteId);
    cupons.set(u.codigo, c);
  }

  const porUsos = <T extends { usos: number; desconto: number }>(a: T, b: T) => b.usos - a.usos || b.desconto - a.desconto;

  return {
    usos: ativos.length,
    clientes: new Set(ativos.map((u) => u.clienteId)).size,
    desconto: centavos(desconto),
    vendido: centavos(vendido),
    devolvidos: usos.length - ativos.length,
    maisAgendados: [...itens.values()].map((i) => ({ ...i, desconto: centavos(i.desconto) })).sort(porUsos),
    porCupom: [...cupons.values()]
      .map(({ ids, ...c }) => ({ ...c, clientes: ids.size, desconto: centavos(c.desconto) }))
      .sort(porUsos),
    quemUsou: [...ativos].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
  };
}
