// Foto enviada aparece na hora, sem F5: quem salva algo com imagem marca os dados
// das telas como velhos, e a lista (ou a tela da cliente e da profissional) busca de novo.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { atualizarTelas, queryClient } from './queryClient';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) ? [p] : [];
  });
}

/** Envia imagem: chama um upload de repositório, o envio público direto ou manda a foto na criação. */
const ENVIA_IMAGEM = /\.upload\w*\(|enviarImagemPublica\(|\bavatarFile,/;

describe('foto nova sem F5', () => {
  it('atualizarTelas marca todas as consultas como velhas', async () => {
    const espiao = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    await atualizarTelas();
    expect(espiao).toHaveBeenCalledWith();
    espiao.mockRestore();
  });

  it('toda tela que envia imagem chama atualizarTelas depois de salvar', () => {
    const lugares = ['pages', 'features', 'components', 'stores', 'hooks'].flatMap((d) => arquivos(path.join(SRC, d)));
    const enviam = lugares.filter((f) => ENVIA_IMAGEM.test(readFileSync(f, 'utf-8')));
    // Produto, serviço, pacote, categoria, promoção, logo, profissional, cliente, fotos, avaliação e avatar.
    expect(enviam.length).toBeGreaterThanOrEqual(13);
    const faltam = enviam.filter((f) => !readFileSync(f, 'utf-8').includes('atualizarTelas('));
    expect(faltam.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
