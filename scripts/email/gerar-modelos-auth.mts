// Gera supabase/templates/*.html (e-mails do login) a partir de
// supabase/functions/_shared/email/auth.ts.
// Uso: node scripts/email/gerar-modelos-auth.mts   (Node 22.6+)
// Depois de gerar, aplique no painel (ver supabase/functions/send-email/README.md).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelosAuth } from '../../supabase/functions/_shared/email/auth.ts';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pasta = join(raiz, 'supabase/templates');
mkdirSync(pasta, { recursive: true });
for (const m of modelosAuth()) {
  writeFileSync(join(pasta, m.arquivo), m.html, 'utf8');
  console.log(`${m.arquivo}  (${m.tipo})  ${m.assunto}`);
}
