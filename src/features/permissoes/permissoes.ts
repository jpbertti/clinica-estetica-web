// Permissões granulares do profissional por clínica (armazenadas em
// profissional_clinicas.permissoes). Admins da clínica têm tudo por padrão.

export type PermissaoProfissional = 'caixa' | 'financeiro' | 'clientes' | 'vender_produtos' | 'lista_espera' | 'estoque';

export interface PermissaoDef {
  key: PermissaoProfissional;
  label: string;
  descricao: string;
}

export const PERMISSOES_PROFISSIONAL: PermissaoDef[] = [
  { key: 'caixa', label: 'Caixa', descricao: 'Abrir/fechar caixa, sangria e entradas' },
  { key: 'financeiro', label: 'Financeiro', descricao: 'Lançar, pagar e excluir despesas da clínica' },
  { key: 'clientes', label: 'Clientes', descricao: 'Cadastrar e editar clientes' },
  { key: 'vender_produtos', label: 'Vender produtos', descricao: 'Registrar vendas de produtos' },
  { key: 'lista_espera', label: 'Lista de espera', descricao: 'Ver e encaixar a lista de espera' },
  { key: 'estoque', label: 'Estoque de insumos', descricao: 'Cadastrar insumos, lançar entradas e ajustar o estoque' },
];

export type PermissoesMap = Partial<Record<PermissaoProfissional, boolean>>;

/** true se o mapa concede a permissão. */
export function hasPermissao(
  map: PermissoesMap | null | undefined,
  key: PermissaoProfissional,
): boolean {
  return !!map?.[key];
}
