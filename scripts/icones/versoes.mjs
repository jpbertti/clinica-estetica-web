// Gera src/components/icons/versoesIconesSistema.ts: um pedaço do md5 de cada
// ícone da biblioteca, que vai no endereço (?v=). Trocou o desenho, muda o
// endereço, e o navegador busca o novo na hora em vez de usar o guardado.
// Roda sozinho no fim do padronizar-icone.sh; o teste do IconeSistema confere.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pasta = path.join(raiz, 'public/icons/icones-sistema');
const linhas = readdirSync(pasta)
  .filter((f) => f.endsWith('.avif'))
  .sort()
  .map((f) => {
    const hash = createHash('md5').update(readFileSync(path.join(pasta, f))).digest('hex').slice(0, 8);
    return `  '${f.replace(/\.avif$/, '')}': '${hash}',`;
  });

writeFileSync(
  path.join(raiz, 'src/components/icons/versoesIconesSistema.ts'),
  `// Gerado por scripts/icones/versoes.mjs. Não editar à mão.\nexport const VERSAO_ICONE_SISTEMA: Record<string, string> = {\n${linhas.join('\n')}\n};\n`,
);
console.log(`versões de ${linhas.length} ícones atualizadas`);
