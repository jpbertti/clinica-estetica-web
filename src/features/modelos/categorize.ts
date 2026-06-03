// Categoriza modelos (de ficha ou de termo) em três grupos para a listagem:
//  - clinica: criados pela clínica (admin) ou legados (criado_por null)
//  - meus: criados pelo usuário logado
//  - outros: compartilhados por OUTROS profissionais, agrupados pelo criador
//            (somente leitura — o profissional copia/reutiliza, não edita)

export interface ModeloBase {
  id: string;
  criadoPor?: string | null;
  criadoPorNome?: string | null;
}

export interface GrupoOutro<T> {
  criadorId: string;
  criadorNome: string;
  modelos: T[];
}

export interface ModelosCategorizados<T> {
  clinica: T[];
  meus: T[];
  outros: GrupoOutro<T>[];
}

export function categorizeModelos<T extends ModeloBase>(
  modelos: T[],
  userId: string | null,
  adminIds: Set<string>,
): ModelosCategorizados<T> {
  const clinica: T[] = [];
  const meus: T[] = [];
  const outrosMap = new Map<string, GrupoOutro<T>>();

  for (const m of modelos) {
    const dono = m.criadoPor ?? null;
    if (!dono || adminIds.has(dono)) {
      clinica.push(m);
    } else if (userId && dono === userId) {
      meus.push(m);
    } else {
      const g = outrosMap.get(dono) ?? {
        criadorId: dono,
        criadorNome: m.criadoPorNome ?? 'Profissional',
        modelos: [],
      };
      g.modelos.push(m);
      outrosMap.set(dono, g);
    }
  }

  return {
    clinica,
    meus,
    outros: Array.from(outrosMap.values()).sort((a, b) =>
      a.criadorNome.localeCompare(b.criadorNome),
    ),
  };
}
