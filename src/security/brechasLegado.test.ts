// Segurança: brechas deixadas para depois na auditoria (lado do repositório).
// Os database/migration_*.sql antigos (a pasta hoje é supabase/database/) recriam funções com o corpo de antes das
// correções (CREATE OR REPLACE); a documentação mandava rodá-los. Quem seguisse
// o passo a passo desfaria a blindagem em produção.
// O teste do banco fica em supabase/tests/seguranca_brechas_perfil_dados_anon.sql.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = process.cwd();
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8');

function arquivosDeDoc(): string[] {
  const docs = ['FEATURES.md', 'supabase/README.md', 'supabase/database/BACKUP_RESTORE.md'];
  const funcoes = join(raiz, 'supabase/functions');
  for (const nome of readdirSync(funcoes)) {
    const readme = `supabase/functions/${nome}/README.md`;
    if (existsSync(join(raiz, readme))) docs.push(readme);
  }
  return docs.filter((d) => existsSync(join(raiz, d)));
}

describe('SQL legado fora do caminho de produção', () => {
  it('não há mais migration_*.sql avulso em supabase/database/', () => {
    const legados = readdirSync(join(raiz, 'supabase/database')).filter((f) => /^migration_.*\.sql$/.test(f));
    expect(legados).toEqual([]);
  });

  it('nenhuma documentação manda rodar um migration_*.sql antigo', () => {
    const citam = arquivosDeDoc().filter((d) => /migration_[a-z0-9_]+\.sql/i.test(ler(d)));
    expect(citam).toEqual([]);
  });
});

describe('compras do cliente sem dados internos do produto', () => {
  it('a tela "Meus produtos" usa a lista própria do cliente (sem custo nem comissão)', () => {
    const fonte = ler('src/repositories/products.ts');
    expect(fonte.includes("rpc('minhas_compras_produtos'")).toBe(true);
  });
});
