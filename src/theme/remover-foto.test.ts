/**
 * Guarda do "Remover foto" (ver DESIGN.md › Imagens). Toda tela que deixa anexar
 * uma foto (<input type="file">) também deixa tirar a foto, com a peça
 * <RemoverFoto> (components/common/RemoverFoto.tsx). Exceções, com o motivo,
 * em JA_TEM_REMOVER.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(path.join(SRC, dir)).flatMap((nome) => {
    const rel = `${dir}/${nome}`;
    if (statSync(path.join(SRC, rel)).isDirectory()) return arquivos(rel);
    return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [rel] : [];
  });
}

const TELAS = ['components', 'features', 'pages'].flatMap(arquivos);

/** Arquivos com anexo que não usam a peça, e por quê. */
const JA_TEM_REMOVER: Record<string, string> = {
  'pages/admin/clientes/AdminImportarClientesPage.tsx': 'anexa uma planilha, não uma foto',
  'pages/admin/financeiro/AdminDespesaFormPage.tsx': 'comprovante: o X ao lado do nome do arquivo tira o anexo',
  'pages/admin/clientes/FotoSessaoPage.tsx': 'várias fotos: cada uma tem a lixeira',
  'pages/usuario/agenda/AvaliarAtendimentoPage.tsx': 'várias fotos: cada uma tem o X',
  'components/admin/CategoriaFormModal.tsx': 'ícone: "Remover imagem e usar ícone padrão"',
  'pages/admin/configuracoes/AdminGerenciadorPromocoesPage.tsx':
    'banner: a imagem é obrigatória (promocoes.imagem_url NOT NULL); tira-se o banner inteiro na lixeira',
};

describe('remover foto', () => {
  const comAnexo = TELAS.filter((a) => /type="file"/.test(readFileSync(path.join(SRC, a), 'utf8')));

  it('toda tela com anexo de foto tem o <RemoverFoto>', () => {
    const faltando = comAnexo.filter(
      (a) => !JA_TEM_REMOVER[a] && !/<RemoverFoto\b/.test(readFileSync(path.join(SRC, a), 'utf8')),
    );
    expect(faltando).toEqual([]);
  });

  it('a lista de exceções não guarda arquivo que já não anexa nada', () => {
    expect(Object.keys(JA_TEM_REMOVER).filter((a) => !comAnexo.includes(a))).toEqual([]);
  });
});
