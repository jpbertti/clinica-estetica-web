/**
 * O Supabase não lança erro: devolve `{ error }`. Uma gravação com `await supabase...`
 * sem ler o resultado engole a recusa do banco (RLS, constraint) e a tela mostra sucesso.
 * Toda chamada precisa ler `{ error }` e lançar, exceto as de "tenta e segue" abaixo.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

/** Arquivos com chamadas de propósito sem checar erro (não bloqueiam a ação principal). */
const TENTA_E_SEGUE = new Set([
  'repositories/dashboard.ts', // registro de atividade
  'repositories/notifications.ts', // aviso para outra pessoa
  'repositories/fotosAntesDepois.ts', // limpeza de arquivo no storage
  'repositories/despesas.ts', // limpeza do comprovante no storage (a despesa já foi salva ou excluída)
  'repositories/subscriptions.ts', // sincroniza endereço na lista de clínicas
  'features/lgpd/consent.ts', // registro de consentimento no cadastro
  'repositories/auditoriaAcesso.ts', // aviso de leitura do prontuário (o log não trava o atendimento)
]);

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('gravações no Supabase', () => {
  it('nenhuma chamada descarta o { error }', () => {
    const achados = arquivos(SRC).flatMap((p) => {
      const rel = path.relative(SRC, p).split(path.sep).join('/');
      if (TENTA_E_SEGUE.has(rel)) return [];
      return readFileSync(p, 'utf-8')
        .split('\n')
        .flatMap((linha, i) => (/^\s*await supabase\s*(\.(from|rpc|storage)\b|$)/.test(linha) ? [`${rel}:${i + 1}`] : []));
    });
    expect(achados, `Leia o { error } e lance: ${achados.join(', ')}`).toEqual([]);
  });
});
