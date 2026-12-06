// Segurança C23: nenhum script versionado pode trazer conta real com senha fixa.
// O fix_super_admin.sql (hoje em supabase/database/) e o seed redefiniam a conta super admin
// (e-mail pessoal) com uma senha escrita no repositório.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = process.cwd();
// supabase/ inclui supabase/database/ (estrutura_completa e fix_super_admin).
const PASTAS = ['scripts', 'supabase'];
const EXTENSOES = /\.(sql|sh|ts|js|cjs|mjs|md)$/;
// Caixas de e-mail de pessoas reais. Contas de teste usam domínios próprios
// (@demo.com, @fase1.test, @seguranca.test...).
const EMAIL_PESSOAL =
  /[A-Za-z0-9._%+-]+@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|bol|uol|terra)\.[a-z.]+/i;

function arquivos(pasta: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(pasta)) {
    if (nome === 'node_modules' || nome.startsWith('.')) continue;
    const p = join(pasta, nome);
    if (statSync(p).isDirectory()) out.push(...arquivos(p));
    else if (EXTENSOES.test(nome)) out.push(p);
  }
  return out;
}

const ler = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8');

describe('scripts sem conta real nem senha fixa (C23)', () => {
  it('nenhum arquivo de scripts/ ou supabase/ cita e-mail pessoal', () => {
    const achados = PASTAS.flatMap((d) => arquivos(join(RAIZ, d)))
      .filter((f) => EMAIL_PESSOAL.test(readFileSync(f, 'utf8')))
      .map((f) => relative(RAIZ, f).replace(/\\/g, '/'));
    expect(achados).toEqual([]);
  });

  it('fix_super_admin.sql não define senha por SQL', () => {
    // Booleanos de propósito: em caso de falha o vitest não imprime o arquivo.
    const sql = ler('supabase/database/fix_super_admin.sql');
    expect({
      encrypted_password: /encrypted_password/i.test(sql),
      crypt: /\bcrypt\s*\(/i.test(sql),
      insert_auth_users: /INSERT\s+INTO\s+auth\.users/i.test(sql),
    }).toEqual({ encrypted_password: false, crypt: false, insert_auth_users: false });
  });

  it('o super admin do seed é uma conta de demonstração', () => {
    const seed = ler('scripts/dev/seed_demo.sql');
    const linha = seed.split(/\r?\n/).find((l) => /seed_user\(.*'super_admin'\)/.test(l));
    expect(linha).toBeDefined();
    // Booleano de propósito: em caso de falha o vitest não imprime a linha.
    expect(/'[^']+@demo\.com'/.test(linha ?? '')).toBe(true);
  });
});
