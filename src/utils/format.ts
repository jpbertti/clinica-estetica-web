export const moeda = (value: number | null | undefined) => {
  if (value === null || value === undefined || Number.isNaN(value)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
};

/**
 * Converte texto em Date. Uma data pura ("2026-11-19", coluna `date`) vira meia-noite
 * no fuso local; `new Date()` a leria como meia-noite UTC, o dia anterior no Brasil.
 */
export const parseData = (input: string | Date): Date => {
  if (input instanceof Date) return input;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(input);
};

/** "19 de nov de 2026" (sem ponto na abreviação do mês). */
export const dataCurta = (input: string | Date, lang = 'pt-BR') =>
  parseData(input).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

/** "19 de nov de 2026 · 14:12". */
export const dataHoraCurta = (input: string | Date, lang = 'pt-BR') => {
  const d = parseData(input);
  return `${dataCurta(d, lang)} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Mês abreviado pelo nome ("jul"), para eixo de gráfico. Aceita "2026-07" ou "2026-07-01". */
export const mesCurto = (input: string, lang = 'pt-BR') => {
  const iso = input.length === 7 ? `${input}-01` : input.slice(0, 10);
  return parseData(iso).toLocaleDateString(lang, { month: 'short' }).replace('.', '');
};

/** "19/11/2026" (ou no formato do idioma). Vazio sem data. */
export const dataBR = (input: string | Date | null | undefined, lang = 'pt-BR') => {
  if (!input) return '';
  return parseData(input).toLocaleDateString(lang);
};

/** "19 de novembro de 2026". */
export const dataLonga = (input: string | Date, lang = 'pt-BR') =>
  new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(parseData(input));

/** "quinta-feira, 19 de novembro de 2026". */
export const dataLongaSemana = (input: string | Date, lang = 'pt-BR') =>
  new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(parseData(input));

/** "19/11/2026 14:05" (dia, mês e ano com dois dígitos e hora). */
export const dataHoraNumerica = (input: string | Date, lang = 'pt-BR') =>
  new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(parseData(input));

const dois = (n: number) => String(n).padStart(2, '0');

/** "14:05", na hora local. */
export const horaMin = (input: string | Date) => {
  const d = parseData(input);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

/** "19/11", na data local. */
export const diaMes = (input: string | Date) => {
  const d = parseData(input);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
};

export const dataHoraBR = (input: string | Date | null | undefined) => {
  if (!input) return '';
  // Data pura ("2026-11-19") é meia-noite local, não UTC (T4).
  const d = parseData(input);
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

export const horaBR = (input: string | Date | null | undefined) => {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

/** "(12) 98765-4321" ou "(12) 3456-7890", formatando desde o primeiro dígito (T6). */
export const mascaraTelefone = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  // Celular (11 dígitos) separa depois de 5; fixo e digitação em curso, depois de 4.
  const corte = d.length === 11 ? 5 : 4;
  if (resto.length <= corte) return `(${ddd}) ${resto}`;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
};

export const mascaraCep = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return digits.replace(/(\d{5})(\d{0,3})/, '$1-$2').replace(/-$/, '');
};

/** "529.982.247-25", formatando desde o primeiro dígito (T5). */
export const mascaraCpf = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  const partes = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join('.');
  return d.length > 9 ? `${partes}-${d.slice(9)}` : partes;
};

/** "12.345.678/0001-90", formatando desde o primeiro dígito. */
/** CPF parcialmente oculto (***.456.789-**): só os seis dígitos do meio; null se incompleto. */
export const cpfOculto = (raw: string | null | undefined): string | null => {
  const d = (raw ?? '').replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : null;
};

export const mascaraCnpj = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

/** Valida um CPF (11 dígitos + dígitos verificadores). */
export const cpfValido = (raw: string): boolean => {
  const cpf = raw.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
};

/** Formata um número em centavos como string `R$ 1.234,56` para exibir num input. */
export const mascaraMoedaDeCentavos = (cents: number) => {
  const v = (Math.max(0, Math.round(cents)) / 100).toFixed(2);
  const [int, dec] = v.split('.');
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${intFmt},${dec}`;
};

/** Máximo de dígitos de um valor em centavos (R$ 99.999.999.999,99): cabe num número seguro (T7). */
const MAX_DIGITOS_CENTAVOS = 13;

/** Converte texto digitado num input monetário em centavos (apenas dígitos). */
export const centavosDaMoeda = (raw: string) => {
  const digits = (raw ?? '').replace(/\D/g, '').slice(0, MAX_DIGITOS_CENTAVOS);
  return digits ? parseInt(digits, 10) : 0;
};

/** Primeira letra maiúscula, resto como veio ("enviado" → "Enviado"). */
export const capitalizar = (v: string | null | undefined) =>
  v ? v.charAt(0).toUpperCase() + v.slice(1) : '';

/** Palavras que chegam do banco sem acento. */
const ACENTOS: Record<string, string> = {
  debito: 'débito', credito: 'crédito', maximo: 'máximo', minimo: 'mínimo', operacao: 'operação',
  servico: 'serviço', servicos: 'serviços', preco: 'preço', comissao: 'comissão', configuracao: 'configuração',
  descricao: 'descrição', sessao: 'sessão', sessoes: 'sessões', numero: 'número', horario: 'horário',
  horarios: 'horários', inicio: 'início', endereco: 'endereço', codigo: 'código', situacao: 'situação',
  observacao: 'observação', observacoes: 'observações', avaliacao: 'avaliação', padrao: 'padrão',
  notificacao: 'notificação', duracao: 'duração', antecedencia: 'antecedência', cartao: 'cartão',
  promocao: 'promoção', cancelamento: 'cancelamento', automatico: 'automático', automatica: 'automática',
  razao: 'razão', unico: 'único', obrigatorio: 'obrigatório', permissao: 'permissão', permissoes: 'permissões',
  usuario: 'usuário', telefone: 'telefone', clinica: 'clínica', pagina: 'página', historico: 'histórico',
  periodo: 'período', medio: 'médio', saida: 'saída', mes: 'mês', nao: 'não', sim: 'sim',
};
const SIGLAS = new Set(['cpf', 'cnpj', 'cep', 'id', 'nfse', 'sms', 'url']);

/**
 * Nome técnico do banco → texto de interface, em caixa de frase:
 * "taxa_debito" → "Taxa débito", "DESCONTO_MAXIMO_PERCENTUAL" → "Desconto máximo percentual",
 * "valorPago" → "Valor pago".
 */
export const humanizarChave = (k: string | null | undefined): string => {
  if (!k) return '';
  const palavras = k
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((p) => {
      const low = p.toLowerCase();
      if (SIGLAS.has(low)) return low === 'nfse' ? 'NFS-e' : low.toUpperCase();
      return low === 'pix' ? 'Pix' : (ACENTOS[low] ?? low);
    });
  return capitalizar(palavras.join(' '));
};

/** Valor que parece nome técnico ("OPERACAO", "cartao_credito") vira texto; o resto passa igual. */
export const humanizarValor = (v: string): string =>
  /^[A-Z0-9_]{3,}$/.test(v) || /^[a-z0-9]+(_[a-z0-9]+)+$/.test(v) ? humanizarChave(v) : v;
