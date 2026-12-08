// ============================================================================
// Modelos de e-mail transacional (fase 5, item 5.1): a porta de entrada.
// ----------------------------------------------------------------------------
// Os modelos ficam separados por quem recebe:
//   modelos/clientes.ts  clientes das clínicas (agendamento, recibo)
//   modelos/clinicas.ts  admins das clínicas (conta e mensalidade do Lembrê)
// O layout e a formatação, comuns a todos, ficam em layout.ts.
//
// Aqui: a lista dos modelos, a validação dos dados e a montagem. Sem Deno nem
// import remoto (testado em src/edge/sendEmail.test.ts).
// ============================================================================
import { DATA_HORA_RE, DATA_RE, montar, type Conteudo, type EmailPronto } from './layout.ts';
import type { Campo, TipoCampo } from './modelos/campos.ts';
import { CAMPOS_CLIENTES, CONTEUDO_CLIENTES, MODELOS_CLIENTES, type DadosClientes } from './modelos/clientes.ts';
import { CAMPOS_CLINICAS, CONTEUDO_CLINICAS, MODELOS_CLINICAS, type DadosClinicas } from './modelos/clinicas.ts';

export { dataBR, dataHoraBR, diaSP, escaparHtml, LOGO_URL, valorBR, type EmailPronto } from './layout.ts';
export { MODELOS_CLIENTES } from './modelos/clientes.ts';
export { MODELOS_CLINICAS } from './modelos/clinicas.ts';

export const MODELOS = [...MODELOS_CLIENTES, ...MODELOS_CLINICAS] as const;
export type Modelo = (typeof MODELOS)[number];

export type DadosModelo = DadosClientes & DadosClinicas;

export function ehModelo(valor: unknown): valor is Modelo {
  return typeof valor === 'string' && (MODELOS as readonly string[]).includes(valor);
}

/** Quem recebe: a cliente da clínica ou a equipe da clínica (conta no Lembrê). */
export function publico(modelo: Modelo): 'cliente' | 'clinica' {
  return (MODELOS_CLIENTES as readonly string[]).includes(modelo) ? 'cliente' : 'clinica';
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

const CAMPOS = { ...CAMPOS_CLIENTES, ...CAMPOS_CLINICAS } as Record<Modelo, Record<string, Campo>>;
const TEXTO_MAX = 200;

function campoValido(tipo: TipoCampo, v: unknown): boolean {
  switch (tipo) {
    case 'texto':
      // Sem quebra de linha: o texto pode ir para o assunto e para o remetente.
      return typeof v === 'string' && v.trim().length > 0 && v.length <= TEXTO_MAX && !/[\r\n]/.test(v);
    case 'link': {
      if (typeof v !== 'string') return false;
      try {
        return new URL(v).protocol === 'https:';
      } catch {
        return false;
      }
    }
    case 'data':
      return typeof v === 'string' && DATA_RE.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10)));
    case 'dataHora':
      return typeof v === 'string' && DATA_HORA_RE.test(v) && !Number.isNaN(Date.parse(v));
    case 'valor':
      return typeof v === 'number' && Number.isFinite(v) && v >= 0;
    case 'inteiro':
      return typeof v === 'number' && Number.isInteger(v) && v >= 0;
  }
}

export type Validacao<M extends Modelo> = { ok: true; dados: DadosModelo[M] } | { ok: false; campo: string };

/** Confere os dados do modelo. Devolve o primeiro campo inválido ou ausente. */
export function validarDados<M extends Modelo>(modelo: M, dados: unknown): Validacao<M> {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return { ok: false, campo: 'dados' };
  const d = dados as Record<string, unknown>;
  for (const [nome, campo] of Object.entries(CAMPOS[modelo])) {
    const v = d[nome];
    if (v === undefined || v === null || v === '') {
      if (campo.opcional) continue;
      return { ok: false, campo: nome };
    }
    if (!campoValido(campo.tipo, v)) return { ok: false, campo: nome };
  }
  return { ok: true, dados: d as unknown as DadosModelo[M] };
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

const CONTEUDO = { ...CONTEUDO_CLIENTES, ...CONTEUDO_CLINICAS } as { [M in Modelo]: (d: DadosModelo[M]) => Conteudo };

/** Monta o e-mail. Os dados precisam ter passado por validarDados. */
export function montarEmail<M extends Modelo>(modelo: M, dados: DadosModelo[M]): EmailPronto {
  return montar((CONTEUDO[modelo] as (d: DadosModelo[M]) => Conteudo)(dados));
}
