import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// P-06: a cópia de segurança lê a produção e nunca grava nela, e o que sai do
// Supabase (fotos, comprovantes, banco) sai criptografado.
const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');
const semComentario = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
const wf = ler('.github/workflows/backup.yml');
const sh = semComentario(ler('scripts/ci/backup.sh'));
const conf = semComentario(ler('scripts/ci/backup-config.sh'));

describe('cópia de segurança', () => {
  it('só roda agendada ou à mão, e não guarda nada no GitHub', () => {
    const gatilhos = wf.slice(wf.indexOf('\non:'), wf.indexOf('\nconcurrency:'));
    expect(gatilhos).toMatch(/schedule:/);
    expect(gatilhos).not.toMatch(/\bpush:|pull_request/);
    expect(wf).not.toMatch(/upload-artifact|actions\/cache/);
  });

  it('a produção nunca é destino: origem só aparece como fonte', () => {
    for (const cmd of sh.match(/rclone (sync|copy|copyto|purge|deletefile)[^\n]*/g) ?? []) {
      const alvos = cmd.match(/"[^"]*"|\S+/g)?.slice(2) ?? [];
      if (/ (purge|deletefile) /.test(cmd)) expect(alvos[0]).toMatch(/^"cofre:/);
      else expect(alvos[1]).not.toMatch(/origem:/);
    }
    for (const r of sh.match(/supabase [^\n]*--remote[^\n]*/g) ?? []) expect(r).toMatch(/^supabase db dump /);
  });

  it('tudo passa pelo cofre criptografado; o destino cru não é usado', () => {
    expect(sh).not.toMatch(/destino:/);
    expect(conf).toMatch(/RCLONE_CONFIG_COFRE_TYPE=crypt/);
    expect(conf).toMatch(/BACKUP_SENHA:\?/);
  });

  it('confere a cópia e para se os arquivos sumirem da origem', () => {
    expect(sh).toMatch(/set -euo pipefail/);
    expect(sh).toMatch(/rclone check "origem:/);
    expect(sh).toMatch(/cmp -s/);
    expect(sh.indexOf('caiu de')).toBeLessThan(sh.indexOf('rclone sync'));
  });
});
