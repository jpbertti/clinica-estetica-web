// Importar clientes por planilha (fase 5, item 5.4): ler o CSV, achar as
// colunas, conferir cada linha e montar o relatório. O banco confere tudo de
// novo (importar_clientes); aqui é a prévia para a clínica corrigir antes.
import { cpfValido } from '@/utils/format';
import { emailValido } from '@/utils/validacao';
import { hojeLocal, nascimentoDeTexto, nascimentoValido } from '@/features/aniversarios/nascimento';

export type Campo = 'nome' | 'email' | 'telefone' | 'cpf' | 'nascimento' | 'observacoes';
export const CAMPOS: Campo[] = ['nome', 'email', 'telefone', 'cpf', 'nascimento', 'observacoes'];

/** Índice da coluna de cada campo (null: não usar). */
export type MapaColunas = Record<Campo, number | null>;

/** Linha conferida. `erros` são chaves de i18n. */
export interface LinhaPlanilha {
  /** Número da linha no arquivo (o cabeçalho é a 1). */
  linha: number;
  nome: string;
  email: string | null;
  telefone: string | null;
  cpf: string | null;
  /** AAAA-MM-DD (item 12.3). */
  nascimento: string | null;
  observacoes: string | null;
  erros: string[];
  /** Linha anterior com o mesmo telefone, e-mail ou CPF. */
  repetidaDe?: number;
}

/** O que vai para o banco (importar_clientes). */
export interface LinhaImportar {
  linha: number;
  nome: string;
  email: string | null;
  telefone: string | null;
  cpf: string | null;
  nascimento: string | null;
  observacoes: string | null;
}

/** Marca de UTF-8 que o Excel pÃµe no inÃ­cio. */
const BOM = String.fromCharCode(0xfeff);

/** Texto do arquivo: UTF-8; se não for, o Windows-1252 do Excel em português. */
export function decodificar(buf: ArrayBuffer): string {
  let texto: string;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    texto = new TextDecoder('windows-1252').decode(buf);
  }
  return texto.startsWith(BOM) ? texto.slice(1) : texto;
}

/** Separador mais usado na primeira linha (fora de aspas): ; , ou tab. */
function separador(texto: string): string {
  const fim = texto.search(/\r?\n/);
  const primeira = fim < 0 ? texto : texto.slice(0, fim);
  const conta: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let aspas = false;
  for (const ch of primeira) {
    if (ch === '"') aspas = !aspas;
    else if (!aspas && ch in conta) conta[ch] += 1;
  }
  const [mais, vezes] = Object.entries(conta).sort((a, b) => b[1] - a[1])[0];
  return vezes > 0 ? mais : ';';
}

/** CSV em linhas e campos (aspas, aspas dobradas, quebra dentro de aspas). */
export function lerCsv(texto: string): string[][] {
  const sep = separador(texto);
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else aspas = false;
      } else campo += ch;
    } else if (ch === '"') {
      aspas = true;
    } else if (ch === sep) {
      linha.push(campo);
      campo = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += ch;
  }
  if (campo !== '' || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ''));
}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const PISTAS: Record<Campo, RegExp> = {
  nome: /^(nome|cliente|paciente)/,
  email: /(e-?mail|^mail)/,
  telefone: /(telefone|celular|whats|^fone|^tel\b|contato)/,
  cpf: /(cpf|documento)/,
  nascimento: /(nascimento|aniversario|^nasc)/,
  observacoes: /(obs|anotac|nota)/,
};

/** Acha as colunas pelo nome do cabeçalho. */
export function adivinharColunas(cabecalho: string[]): MapaColunas {
  const mapa: MapaColunas = { nome: null, email: null, telefone: null, cpf: null, nascimento: null, observacoes: null };
  const usadas = new Set<number>();
  for (const campo of CAMPOS) {
    const i = cabecalho.findIndex((c, idx) => !usadas.has(idx) && PISTAS[campo].test(semAcento(c)));
    if (i >= 0) {
      mapa[campo] = i;
      usadas.add(i);
    }
  }
  return mapa;
}

/** Só os números do telefone, sem o 55 do país. */
function telefoneDe(v: string): string {
  let d = v.replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  return d;
}

/** Confere as linhas (a primeira é o cabeçalho). */
export function validarLinhas(linhas: string[][], mapa: MapaColunas): LinhaPlanilha[] {
  const valor = (l: string[], campo: Campo) => (mapa[campo] == null ? '' : (l[mapa[campo] as number] ?? '').trim());
  const vistos = new Map<string, number>();
  const hoje = hojeLocal();
  return linhas.slice(1).map((l, i) => {
    const numero = i + 2;
    const nome = valor(l, 'nome').replace(/\s+/g, ' ');
    const email = valor(l, 'email').toLowerCase() || null;
    const telefone = telefoneDe(valor(l, 'telefone')) || null;
    const cpf = valor(l, 'cpf').replace(/\D/g, '') || null;
    const observacoes = valor(l, 'observacoes') || null;
    const nascTexto = nascimentoDeTexto(valor(l, 'nascimento'));
    const nascimento = nascTexto || null;

    const erros: string[] = [];
    if (nome.length < 2) erros.push('importarClientes.errNome');
    if (email && !emailValido(email)) erros.push('importarClientes.errEmail');
    if (telefone && telefone.length !== 10 && telefone.length !== 11) erros.push('importarClientes.errTelefone');
    if (cpf && !cpfValido(cpf)) erros.push('importarClientes.errCpf');
    if (nascTexto === null || !nascimentoValido(nascTexto, hoje)) erros.push('importarClientes.errNascimento');
    if (!email && !telefone) erros.push('importarClientes.errContato');

    const linha: LinhaPlanilha = { linha: numero, nome, email, telefone, cpf, nascimento, observacoes, erros };
    if (!erros.length) {
      const chaves = [email && `e:${email}`, telefone && `t:${telefone}`, cpf && `c:${cpf}`].filter(Boolean) as string[];
      const antes = chaves.map((k) => vistos.get(k)).find((n) => n != null);
      if (antes != null) linha.repetidaDe = antes;
      else chaves.forEach((k) => vistos.set(k, numero));
    }
    return linha;
  });
}

/** Linhas prontas: sem erro e não repetidas. */
export function linhasParaImportar(linhas: LinhaPlanilha[]): LinhaImportar[] {
  return linhas
    .filter((l) => !l.erros.length && l.repetidaDe == null)
    .map(({ linha, nome, email, telefone, cpf, nascimento, observacoes }) => ({
      linha,
      nome,
      email,
      telefone,
      cpf,
      nascimento,
      observacoes,
    }));
}

const celula = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (linhas: string[][]) => linhas.map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n';

/** Modelo para a clínica preencher. */
export function modeloCsv(): string {
  return csv([
    ['Nome', 'E-mail', 'Telefone', 'CPF', 'Nascimento', 'Observações'],
    ['Maria Souza', 'maria@exemplo.com', '(11) 99999-0000', '529.982.247-25', '15/03/1990', 'Pele sensível'],
  ]);
}

/** Relatório do que aconteceu com cada linha. */
export function relatorioCsv(itens: Array<{ linha: number; nome: string; resultado: string; motivo: string }>): string {
  return csv([['Linha', 'Nome', 'Resultado', 'Motivo'], ...itens.map((i) => [String(i.linha), i.nome, i.resultado, i.motivo])]);
}
