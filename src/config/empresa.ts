// Quem é o Vellora nos documentos legais (termos para clínicas, DPA e
// política de privacidade). Vem de variáveis de ambiente para trocar sem
// mexer no código: ao abrir a empresa ou ganhar o domínio, é só preencher.
// Campo vazio some do texto em vez de mostrar um valor inventado.

const env = (v: string | undefined) => (v ?? '').trim();

export interface Empresa {
  /** Nome que aparece nos textos ("Vellora" quando não há razão social). */
  nome: string;
  razaoSocial: string;
  cnpj: string;
  endereco: string;
  /** Cidade/UF do foro do contrato. */
  foro: string;
  dpoNome: string;
  dpoEmail: string;
}

export function lerEmpresa(e: Record<string, string | undefined> = import.meta.env): Empresa {
  const razaoSocial = env(e.VITE_EMPRESA_RAZAO_SOCIAL);
  return {
    nome: razaoSocial || 'Vellora',
    razaoSocial,
    cnpj: env(e.VITE_EMPRESA_CNPJ),
    endereco: env(e.VITE_EMPRESA_ENDERECO),
    foro: env(e.VITE_EMPRESA_FORO),
    dpoNome: env(e.VITE_DPO_NOME),
    dpoEmail: env(e.VITE_DPO_EMAIL),
  };
}

export const EMPRESA = lerEmpresa();

/** "Razão Social (CNPJ 00.000.000/0001-00, endereço)", só com o que existe. */
export function identificacao(emp: Empresa = EMPRESA): string {
  const extras = [emp.cnpj ? `CNPJ ${emp.cnpj}` : '', emp.endereco].filter(Boolean);
  return extras.length ? `${emp.nome} (${extras.join(', ')})` : emp.nome;
}

/** Como falar com o encarregado. Sem e-mail configurado, aponta para o suporte. */
export function contatoDpo(emp: Empresa = EMPRESA): string {
  if (emp.dpoNome && emp.dpoEmail) return `${emp.dpoNome}, pelo e-mail ${emp.dpoEmail}`;
  if (emp.dpoEmail) return `pelo e-mail ${emp.dpoEmail}`;
  if (emp.dpoNome) return `${emp.dpoNome}, pelo canal de suporte da Plataforma`;
  return 'pelo canal de suporte da Plataforma';
}
