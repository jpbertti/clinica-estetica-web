/**
 * Regra: toda migration nova em supabase/migrations/ também entra no fim de
 * supabase/database/estrutura_completa.sql, com o marcador "-- >>> <arquivo>.sql",
 * na mesma ordem e com o mesmo conteúdo. O CI ainda roda o arquivo num banco
 * vazio e compara o schema com o das migrations.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '..', '..');
const PASTA_MIGRATIONS = path.join(RAIZ, 'supabase', 'migrations');
const ESTRUTURA = readFileSync(path.join(RAIZ, 'supabase', 'database', 'estrutura_completa.sql'), 'utf-8');

/** A baseline é o próprio corpo do estrutura_completa. */
const BASELINE = '20261119000000_baseline.sql';

const migrations = readdirSync(PASTA_MIGRATIONS)
  .filter((f) => f.endsWith('.sql') && f !== BASELINE)
  .sort();

/** Ignora espaços e quebras de linha (CRLF/LF, indentação). */
const normalizar = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('estrutura_completa.sql acompanha as migrations', () => {
  it('cada migration tem o marcador "-- >>> arquivo", na ordem', () => {
    const marcadores = [...ESTRUTURA.matchAll(/^-- >>> (\S+\.sql)\s*$/gm)].map((m) => m[1]);
    expect(marcadores).toEqual(migrations);
  });

  it.each(migrations)('%s está inteira no estrutura_completa', (arquivo) => {
    const sql = readFileSync(path.join(PASTA_MIGRATIONS, arquivo), 'utf-8');
    expect(normalizar(ESTRUTURA).includes(normalizar(sql))).toBe(true);
  });
});
